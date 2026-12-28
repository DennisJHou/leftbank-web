"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { after } from "next/server";
import { one, query, tx } from "@/lib/db";
import { hashPassword, randomToken, sha256, verifyPassword } from "@/lib/crypto";
import {
  createSession,
  destroyAllSessions,
  destroySession,
  getEducation,
  LOCK_MINUTES,
  MAX_FAILED_LOGINS,
} from "@/lib/auth";
import { deriveIdentity } from "@/lib/identity";
import { appUrl, resetPasswordEmail, verifyEmail } from "@/lib/mail";
import { parseEducationForm, validateEducationForIdentity } from "@/lib/education-form";
import { PASSWORD_MIN } from "@/lib/constants";
import { allow, allowFromHere, clearFromHere, TOO_MANY, watchIp } from "@/lib/rate-limit";
import { proveSignup, SIGNUP_COOKIE, type SignupData } from "@/lib/signup-proof";

export type FormState = { error?: string; ok?: string; needPassword?: boolean } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function str(fd: FormData, key: string) {
  return String(fd.get(key) ?? "").replaceAll("\0", "").trim();
}

/** 只允許站內路徑，避免開放式重新導向 */
function safeNext(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/me";
  return next;
}

async function issueToken(
  userId: string,
  purpose: "verify" | "reset",
  hours: number,
  signup: SignupData | null = null,
  browserHash: string | null = null,
) {
  const token = randomToken();
  await query(
    `insert into auth_tokens (token_hash, user_id, purpose, expires_at, signup, browser_hash)
     values ($1, $2, $3, now() + make_interval(hours => $4), $5::jsonb, $6)`,
    [sha256(token), userId, purpose, hours, signup ? JSON.stringify(signup) : null, browserHash],
  );
  return token;
}

// ─── 註冊 ──────────────────────────────────────────────

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const name = str(fd, "name");
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  // 系友可以同時是學生或老師；學生和老師互斥
  const role = str(fd, "role");
  const flags = { student: role === "student", teacher: role === "teacher", alumni: fd.get("is_alumni") === "1" };

  if (!name) return { error: "請填寫姓名。" };
  if (name.length > 40) return { error: "姓名請在 40 字以內。" };
  if (!EMAIL_RE.test(email)) return { error: "請填寫正確的 email。" };
  if (password.length < PASSWORD_MIN) return { error: `密碼至少需要 ${PASSWORD_MIN} 個字元。` };

  if (password.length > 200) return { error: "密碼請在 200 字以內。" };

  const parsed = parseEducationForm(fd);
  if ("error" in parsed) return { error: parsed.error };
  const edu = parsed.rows;
  const err = validateEducationForIdentity(flags, edu);
  if (err) return { error: err };

  // 只限制同一個信箱；同一個校園 IP 有很多人註冊是正常的，只記錄不擋
  if (!(await allowFromHere("signup", email, 5, 3600)) || !(await allow("signup-email", email, 10, 3600))) return { error: TOO_MANY };
  await watchIp("signup-burst", 300, 3600);

  const roleTeacher = flags.teacher;
  // 有填學號的學生、系友：驗證 email 後立即可用；教師、沒有學號的系友：需要管理員審核
  const hasStudentNo = edu.some((e) => e.student_no);
  const status = hasStudentNo ? "active" : "pending";
  const passwordHash = await hashPassword(password);

  const existing = await one<{ id: string; email_verified_at: Date | null }>(
    "select id, email_verified_at from users where email = $1",
    [email],
  );
  if (existing?.email_verified_at) return { error: "這個 email 已經註冊過了，請直接登入；忘記密碼可以重設。" };

  const userId = await tx(async (t) => {
    let id: string;
    if (existing) {
      // 尚未驗證的帳號：以這次填寫的資料為準（真正能收信的人才能完成驗證）
      id = existing.id;
      await t.query(
        `update users set name = $2, password_hash = $3, role_teacher = $4, teacher_verified = false,
                status = case when status = 'suspended' then status else $5 end where id = $1`,
        [id, name, passwordHash, roleTeacher, status],
      );
      await t.query("delete from education where user_id = $1", [id]);
    } else {
      const row = await t.one<{ id: string }>(
        "insert into users (name, email, password_hash, role_teacher, status) values ($1, $2, $3, $4, $5) returning id",
        [name, email, passwordHash, roleTeacher, status],
      );
      id = row!.id;
    }
    for (const e of edu) {
      await t.query(
        "insert into education (user_id, degree, student_no, entry_year, grad_year) values ($1, $2, $3, $4, $5)",
        [id, e.degree, e.student_no, e.entry_year, e.grad_year],
      );
    }
    return id;
  });

  // 驗證信只對「這一次」填的資料有效，並記住是哪個瀏覽器註冊的
  const browser = randomToken();
  const token = await issueToken(userId, "verify", 24, { name, password_hash: passwordHash, role_teacher: roleTeacher, status, education: edu }, sha256(browser));
  (await cookies()).set(SIGNUP_COOKIE, browser, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 2 * 86400,
  });
  after(() => verifyEmail(email, name, appUrl(`/verify?token=${token}`)));
  redirect(`/signup/check-email?email=${encodeURIComponent(email)}`);
}

export async function resendVerification(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  const user = await one<{ id: string; name: string; email_verified_at: Date | null; recent: boolean }>(
    `select u.id, u.name, u.email_verified_at,
            exists (select 1 from auth_tokens t where t.user_id = u.id and t.purpose = 'verify'
                    and t.created_at > now() - interval '60 seconds') as recent
       from users u where u.email = $1`,
    [email],
  );
  if (user && !user.email_verified_at && !user.recent && (await allow("verify-mail", email, 10, 3600))) {
    // 優先沿用這個瀏覽器註冊時填的資料
    const browser = (await cookies()).get(SIGNUP_COOKIE)?.value;
    const prev = await one<{ signup: SignupData | null; browser_hash: string | null }>(
      `select signup, browser_hash from auth_tokens where user_id = $1 and purpose = 'verify'
        order by (browser_hash is not distinct from $2) desc, created_at desc limit 1`,
      [user.id, browser ? sha256(browser) : ""],
    );
    const token = await issueToken(user.id, "verify", 24, prev?.signup, prev?.browser_hash);
    after(() => verifyEmail(email, user.name, appUrl(`/verify?token=${token}`)));
  }
  return { ok: "如果這個 email 還沒驗證，我們已經重新寄出驗證信（一分鐘內只會寄一次）。" };
}

/** 驗證頁的按鈕：驗證 email 並登入（用按鈕而不是點連結就生效，避免信箱掃描器誤觸） */
export async function confirmEmail(_: FormState, fd: FormData): Promise<FormState> {
  const token = str(fd, "token");
  const proof = await proveSignup(token, String(fd.get("password") ?? ""));
  if (proof.result === "invalid") {
    await watchIp("invalid-token", 100, 900);
    return { error: "驗證連結無效或已過期，請重新寄送驗證信。" };
  }
  if (proof.result === "need-password") return { needPassword: true, error: "請輸入註冊時設定的密碼，確認是你本人。" };
  if (proof.result === "too-many") return { error: TOO_MANY };
  if (proof.result === "wrong-password") {
    return { needPassword: true, error: "密碼和這封驗證信的註冊資料不符。如果你註冊過不只一次，請改用另一封驗證信，或重新註冊一次。" };
  }
  const row = await tx(async (t) => {
    const used = await t.one<{ user_id: string; signup: SignupData | null }>(
      `update auth_tokens set used_at = now()
        where token_hash = $1 and purpose = 'verify' and used_at is null and expires_at > now()
        returning user_id, signup`,
      [sha256(token)],
    );
    if (!used) return null;
    const u = await t.one<{ password_hash: string; email_verified_at: Date | null }>(
      "select password_hash, email_verified_at from users where id = $1 for update",
      [used.user_id],
    );
    const d = used.signup;
    // 帳號資料在這之後被別次註冊改過：以這封驗證信對應的資料為準
    if (d && !u!.email_verified_at && u!.password_hash !== d.password_hash) {
      await t.query(
        `update users set name = $2, password_hash = $3, role_teacher = $4, teacher_verified = false,
                status = case when status = 'suspended' then status else $5 end where id = $1`,
        [used.user_id, d.name, d.password_hash, d.role_teacher, d.status],
      );
      await t.query("delete from education where user_id = $1", [used.user_id]);
      for (const e of d.education) {
        await t.query(
          "insert into education (user_id, degree, student_no, entry_year, grad_year) values ($1, $2, $3, $4, $5)",
          [used.user_id, e.degree, e.student_no, e.entry_year, e.grad_year],
        );
      }
    }
    await t.query("update auth_tokens set used_at = now() where user_id = $1 and purpose = 'verify' and used_at is null", [used.user_id]);
    // 密碼雜湊不用再留在驗證紀錄裡
    await t.query("update auth_tokens set signup = null where user_id = $1", [used.user_id]);
    return t.one<{ user_id: string; status: string }>(
      "update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1 returning id as user_id, status",
      [used.user_id],
    );
  });
  if (!row) return { error: "驗證連結無效或已過期，請重新寄送驗證信。" };
  (await cookies()).delete(SIGNUP_COOKIE);
  if (row.status === "suspended") return { error: "這個帳號已被停用。" };
  await createSession(row.user_id);
  if (row.status === "pending") redirect("/me?welcome=pending");
  // 系友與老師驗證完直接帶去寫故事，不要停在帳號頁等他自己找入口
  const [edu, u] = await Promise.all([
    getEducation(row.user_id),
    one<{ role_teacher: boolean; teacher_verified: boolean }>("select role_teacher, teacher_verified from users where id = $1", [row.user_id]),
  ]);
  const canBeListed = deriveIdentity(edu, u?.role_teacher ?? false, u?.teacher_verified ?? false).canBeListed;
  redirect(canBeListed ? "/me/story?welcome=1" : "/me?welcome=1");
}

// ─── 登入、登出 ────────────────────────────────────────

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const next = safeNext(str(fd, "next"));
  if (!email || !password) return { error: "請輸入 email 和密碼。" };
  if (password.length > 200) return { error: "email 或密碼不正確。" };
  // 鎖的是「這個帳號＋這個來源」，別人亂試不會鎖住本人；全部來源合計另有 50 次上限，擋分散式猜密碼
  if (
    !(await allowFromHere("login", email, MAX_FAILED_LOGINS, LOCK_MINUTES * 60)) ||
    !(await allow("login-account", email, 50, LOCK_MINUTES * 60))
  ) {
    return { error: `登入失敗次數過多，請 ${LOCK_MINUTES} 分鐘後再試。` };
  }

  const user = await one<{ id: string; password_hash: string; status: string; email_verified_at: Date | null }>(
    "select id, password_hash, status, email_verified_at from users where email = $1",
    [email],
  );
  const ok = await verifyPassword(password, user?.password_hash);
  if (!user || !ok) {
    await watchIp("login-failures", 100, 900);
    return { error: "email 或密碼不正確。" };
  }
  await clearFromHere("login", email);
  if (!user.email_verified_at) {
    redirect(`/signup/check-email?email=${encodeURIComponent(email)}&unverified=1`);
  }
  if (user.status === "suspended") return { error: "這個帳號已被停用。如有疑問，請來信 leftbank.psy@gmail.com。" };
  await createSession(user.id);
  redirect(next);
}

export async function logout() {
  await destroySession();
  redirect("/");
}

// ─── 忘記密碼 ──────────────────────────────────────────

export async function requestPasswordReset(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  const user = await one<{ id: string; name: string; recent: boolean }>(
    `select u.id, u.name,
            exists (select 1 from auth_tokens t where t.user_id = u.id and t.purpose = 'reset'
                    and t.created_at > now() - interval '60 seconds') as recent
       from users u where u.email = $1 and u.email_verified_at is not null and u.status <> 'suspended'`,
    [email],
  );
  if (user && !user.recent && (await allow("reset-mail", email, 10, 3600))) {
    const token = await issueToken(user.id, "reset", 1);
    after(() => resetPasswordEmail(email, user.name, appUrl(`/reset-password?token=${token}`)));
  }
  return { ok: "如果這個 email 有註冊，我們已經寄出重設密碼的信，請在 1 小時內完成設定。" };
}

export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const token = str(fd, "token");
  const password = String(fd.get("password") ?? "");
  if (password.length < PASSWORD_MIN) return { error: `密碼至少需要 ${PASSWORD_MIN} 個字元。` };
  if (password.length > 200) return { error: "密碼請在 200 字以內。" };
  const row = await one<{ user_id: string }>(
    `update auth_tokens set used_at = now()
      where token_hash = $1 and purpose = 'reset' and used_at is null and expires_at > now()
      returning user_id`,
    [sha256(token)],
  );
  if (!row) {
    await watchIp("invalid-token", 100, 900);
    return { error: "連結無效或已過期，請重新申請重設密碼。" };
  }
  await query("update users set password_hash = $2, failed_attempts = 0, locked_until = null where id = $1", [
    row.user_id,
    await hashPassword(password),
  ]);
  await destroyAllSessions(row.user_id);
  redirect("/login?reset=1");
}

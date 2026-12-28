import "server-only";
import { cookies } from "next/headers";
import { one } from "./db";
import { sha256, verifyPassword } from "./crypto";
import { allow } from "./rate-limit";
import type { EduInput } from "./education-form";

/** 註冊時放在瀏覽器的隨機值：同一個瀏覽器點驗證信可以直接完成，不用再輸入密碼 */
export const SIGNUP_COOKIE = "lb_signup";

export type SignupData = {
  name: string;
  password_hash: string;
  role_teacher: boolean;
  status: "active" | "pending";
  education: EduInput[];
};

async function findToken(token: string) {
  return one<{ password_hash: string; browser_hash: string | null }>(
    `select coalesce(t.signup->>'password_hash', u.password_hash) as password_hash, t.browser_hash
       from auth_tokens t join users u on u.id = t.user_id
      where t.token_hash = $1 and t.purpose = 'verify' and t.used_at is null and t.expires_at > now()`,
    [sha256(token)],
  );
}

async function sameBrowser(browserHash: string | null) {
  const v = (await cookies()).get(SIGNUP_COOKIE)?.value;
  return Boolean(v && browserHash && sha256(v) === browserHash);
}

/** 驗證頁要不要先顯示密碼欄 */
export async function needsPassword(token: string) {
  const row = await findToken(token);
  return Boolean(row && !(await sameBrowser(row.browser_hash)));
}

/**
 * 收得到信不代表是註冊的那個人：別人可能拿你的 email 註冊，等你點信。
 * 所以要是同一個瀏覽器，或知道「那一次註冊」設的密碼。
 */
export async function proveSignup(
  token: string,
  password: string,
): Promise<{ result: "ok" | "invalid" | "need-password" | "wrong-password" | "too-many" }> {
  const row = await findToken(token);
  if (!row) return { result: "invalid" };
  if (await sameBrowser(row.browser_hash)) return { result: "ok" };
  if (!password) return { result: "need-password" };
  if (password.length > 200) return { result: "wrong-password" };
  if (!(await allow("verify-password", token, 10, 900))) return { result: "too-many" };
  return { result: (await verifyPassword(password, row.password_hash)) ? "ok" : "wrong-password" };
}

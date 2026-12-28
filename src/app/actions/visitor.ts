"use server";

import { one, query } from "@/lib/db";
import { HELPFUL_LABEL, VISITOR_IDENTITY_LABEL } from "@/lib/constants";
import { allowIp, TOO_MANY } from "@/lib/rate-limit";
import type { FormState } from "./auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
/** 機器人會填的隱藏欄位：有值就假裝成功，不寫入 */
const isBot = (fd: FormData) => text(fd, "website") !== "";

async function storyExists(alumniId: string) {
  return Boolean(
    await one("select 1 from stories where user_id = $1 and status = 'published' and campaign_id is null", [alumniId]),
  );
}

/** 文章底部的匿名回饋：只存身分標籤與回答，不存任何個資 */
export async function sendStoryFeedback(_: FormState, fd: FormData): Promise<FormState> {
  if (isBot(fd)) return { ok: "已收到，謝謝你。" };
  const alumniId = text(fd, "alumni_id");
  const identity = text(fd, "identity");
  const helpful = text(fd, "helpful");
  const comment = text(fd, "comment").slice(0, 300);
  if (!(identity in VISITOR_IDENTITY_LABEL)) return { error: "請先選擇你的身分。" };
  if (helpful && !(helpful in HELPFUL_LABEL)) return { error: "回饋選項無效。" };
  if (!helpful && !comment) return { error: "請選一個答案，或寫一句話。" };
  if (!(await allowIp("feedback", 10, 3600))) return { error: TOO_MANY };
  if (!(await storyExists(alumniId))) return { error: "找不到這篇故事。" };
  await query("insert into story_feedback (alumni_id, identity, helpful, comment) values ($1, $2, $3, $4)", [
    alumniId,
    identity,
    helpful || null,
    comment || null,
  ]);
  return { ok: "已收到，謝謝你。" };
}

export async function subscribeNewsletter(_: FormState, fd: FormData): Promise<FormState> {
  if (isBot(fd)) return { ok: "訂閱完成。有新故事時會寄信給你。" };
  const email = text(fd, "email").toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) return { error: "請輸入正確的 Email。" };
  if (!(await allowIp("subscribe", 5, 3600))) return { error: TOO_MANY };
  await query("insert into subscribers (email) values ($1) on conflict do nothing", [email]);
  return { ok: "訂閱完成。有新故事時會寄信給你。" };
}

/** 想跟前輩聊聊：只進後台等團隊審核，系友的聯絡方式不會經過這裡 */
export async function sendReferralRequest(_: FormState, fd: FormData): Promise<FormState> {
  if (isBot(fd)) return { ok: "已送出。" };
  const alumniId = text(fd, "alumni_id");
  const name = text(fd, "name");
  const identity = text(fd, "identity");
  const email = text(fd, "email").toLowerCase();
  const question = text(fd, "question");
  if (!name || name.length > 50) return { error: "請填寫姓名（50 字以內）。" };
  if (!identity || identity.length > 60) return { error: "請填寫系級或身分。" };
  if (!EMAIL_RE.test(email) || email.length > 200) return { error: "請輸入正確的聯絡信箱。" };
  if (question.length < 10) return { error: "想請教的問題請至少寫 10 個字。" };
  if (question.length > 600) return { error: "想請教的問題請在 600 字以內。" };
  if (!(await allowIp("referral", 3, 3600))) return { error: TOO_MANY };
  if (!(await storyExists(alumniId))) return { error: "找不到這位系友。" };
  await query(
    "insert into referral_requests (alumni_id, name, identity, email, question) values ($1, $2, $3, $4, $5)",
    [alumniId, name, identity, email, question],
  );
  return { ok: "已送出。團隊審核後會與系友確認，並以 Email 回覆你。" };
}

import "server-only";
import { runAgent } from "./run";

/**
 * 在 after() 裡呼叫：有 AGENT_SECRET 時，打到 /api/agent/run（獨立的函式，maxDuration 300 秒）；
 * 本機沒有設定時，直接在同一個行程裡執行。
 */
/**
 * 自己的網址。這裡會帶著 AGENT_SECRET 發請求，所以絕不能用請求裡的 Host 標頭決定（可被偽造，密鑰會被送到別人的伺服器）
 */
export function selfOrigin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT || 3000}`;
}

export async function triggerRun(runId: string, origin: string) {
  const secret = process.env.AGENT_SECRET;
  if (!secret) {
    await runAgent(runId);
    return;
  }
  try {
    const res = await fetch(`${origin}/api/agent/run`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ runId }),
    });
    if (!res.ok) throw new Error(`agent route ${res.status}`);
  } catch (e) {
    console.error("[agent] trigger failed, running inline", e);
    await runAgent(runId);
  }
}

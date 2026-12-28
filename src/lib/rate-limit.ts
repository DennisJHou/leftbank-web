import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { one, query } from "./db";

/**
 * 限流與異常偵測。很多受試者會共用同一個校園 IP，所以：
 * - 會擋人的限制只針對「帳號」或「帳號＋來源」，不針對單一 IP
 * - 整個 IP 的異常（watchIp）只記錄並通知，不影響任何使用者
 * RATE_LIMIT_MODE=off 可以全部關閉。資料庫出錯時一律放行，不讓限流弄壞登入與註冊。
 */
export const TOO_MANY = "嘗試次數太多，請稍後再試。";

const enabled = () => process.env.RATE_LIMIT_MODE !== "off";

/** IPv4 數量少，單純雜湊可以反推，所以要加上伺服器端的密鑰 */
const keyed = (text: string) =>
  createHmac("sha256", process.env.CRON_SECRET || "local").update(text).digest("hex").slice(0, 32);

export async function clientIp() {
  const h = await headers();
  // Vercel 會覆寫這些標頭，使用者無法偽造
  return h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

/** 計數加一並回傳目前次數（固定時間窗）；出錯時回傳 0 */
async function hit(scope: string, id: string, windowSec: number): Promise<number> {
  if (!enabled()) return 0;
  try {
    const row = await one<{ count: number }>(
      `insert into rate_limits (key, count, reset_at) values ($1, 1, now() + make_interval(secs => $2))
       on conflict (key) do update set
         count    = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
         reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
       returning count`,
      [`${scope}:${keyed(id)}`, windowSec],
    );
    return row?.count ?? 0;
  } catch (e) {
    console.error("[rate-limit] 計數失敗，這次放行", scope, e);
    return 0;
  }
}

/** 針對帳號的限制。回傳 true 代表這次允許 */
export async function allow(scope: string, id: string, limit: number, windowSec: number) {
  return (await hit(scope, id, windowSec)) <= limit;
}

/** 針對「帳號＋來源」的限制：別人在其他地方亂試，不會鎖住本人 */
export async function allowFromHere(scope: string, id: string, limit: number, windowSec: number) {
  return allow(scope, `${id}|${await clientIp()}`, limit, windowSec);
}

/** 成功之後歸零 */
export async function clearFromHere(scope: string, id: string) {
  try {
    await query("delete from rate_limits where key = $1", [`${scope}:${keyed(`${id}|${await clientIp()}`)}`]);
  } catch (e) {
    console.error("[rate-limit] 歸零失敗", scope, e);
  }
}

async function record(kind: string, sourceHash: string | null, count: number) {
  console.error(`[security] ${kind} count=${count} source=${sourceHash ?? "all"}`);
  try {
    await query("insert into security_events (kind, source_hash, count) values ($1, $2, $3)", [kind, sourceHash, count]);
  } catch (e) {
    console.error("[security] 事件寫入失敗", e);
  }
}

/** 同一個 IP 的異常量：剛好達到門檻時記錄一次，不擋人 */
export async function watchIp(kind: string, threshold: number, windowSec: number) {
  const ip = await clientIp();
  const n = await hit(`watch-${kind}`, ip, windowSec);
  if (n === threshold) await record(kind, keyed(ip), n);
}

/** 全站總量：剛好達到門檻時記錄一次，回傳 true 代表這次該通知管理員 */
export async function watchTotal(kind: string, threshold: number, windowSec: number) {
  const n = await hit(`total-${kind}`, "all", windowSec);
  if (n !== threshold) return false;
  await record(kind, null, n);
  return true;
}

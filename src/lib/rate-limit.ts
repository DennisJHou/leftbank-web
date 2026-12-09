import "server-only";
import { headers } from "next/headers";
import { one } from "./db";
import { sha256 } from "./crypto";
import { ipFromHeaders } from "./ip-allow";

export const TOO_MANY = "嘗試次數太多，請稍後再試。";

export async function clientIp() {
  return ipFromHeaders(await headers()) || "unknown";
}

/**
 * 固定時間窗計數。回傳 true 代表這次允許。
 * 資料存在資料庫，Vercel 多個函式實例之間也共用同一份計數。
 */
export async function allow(scope: string, id: string, limit: number, windowSec: number): Promise<boolean> {
  const key = `${scope}:${sha256(id).slice(0, 32)}`;
  const row = await one<{ count: number }>(
    `insert into rate_limits (key, count, reset_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count    = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
       reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
     returning count`,
    [key, windowSec],
  );
  return (row?.count ?? 0) <= limit;
}

/** 以訪客 IP 限流 */
export async function allowIp(scope: string, limit: number, windowSec: number) {
  return allow(scope, await clientIp(), limit, windowSec);
}

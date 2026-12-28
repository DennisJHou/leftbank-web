/**
 * 後台 IP 白名單（proxy 與伺服器端共用，不能 import server-only）。
 * ADMIN_ALLOWED_IPS 例："140.112.0.0/16, 203.0.113.5, 2001:db8::1"。留空代表不限制。
 */

/** 取得訪客 IP。Vercel 會覆寫這些標頭，使用者無法偽造 */
export function ipFromHeaders(h: Headers): string {
  return (
    h.get("x-real-ip")?.trim() ||
    h.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    h.get("x-forwarded-for")?.split(",")[0].trim() ||
    ""
  );
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = n * 256 + Number(p);
  }
  return n;
}

function matches(ip: string, rule: string): boolean {
  const [base, bitsRaw] = rule.split("/");
  const v4 = ipv4ToInt(ip.replace(/^::ffff:/i, ""));
  const b4 = ipv4ToInt(base);
  if (v4 != null && b4 != null) {
    const bits = bitsRaw == null ? 32 : Number(bitsRaw);
    if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
    if (bits === 0) return true;
    const mask = 2 ** 32 - 2 ** (32 - bits);
    return (v4 & mask) >>> 0 === (b4 & mask) >>> 0;
  }
  // IPv6 只支援完整位址比對
  return bitsRaw == null && ip.toLowerCase() === base.toLowerCase();
}

export function adminIpAllowed(ip: string): boolean {
  const raw = process.env.ADMIN_ALLOWED_IPS?.trim();
  if (!raw) return true;
  if (!ip) return false;
  return raw
    .split(/[,\s]+/)
    .filter(Boolean)
    .some((rule) => matches(ip, rule));
}

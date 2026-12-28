import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** 照片放在 Supabase Storage，CSP 要允許那個網域的圖片 */
const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();

/**
 * 內容安全政策：就算哪天有 XSS，也不能載入外部腳本、不能把資料送到別的網站、不能被別的網站用 iframe 嵌入（點擊劫持）。
 * App Router 會產生行內腳本，所以 script-src 需要 'unsafe-inline'。
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${supabaseOrigin ? ` ${supabaseOrigin}` : ""}`,
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "frame-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  // 不在回應標頭透露使用的框架
  poweredByHeader: false,
  // PGlite 內含 WASM 與資料檔，交給 Node 直接載入，不經過打包
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: {
    serverActions: {
      // 照片與主視覺在瀏覽器端先縮圖，這個上限只是保險
      bodySizeLimit: "6mb",
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

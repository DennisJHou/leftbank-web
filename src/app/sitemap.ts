import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/mail";

/** 只列公開的靜態頁；系友個人頁含個資，不主動送給搜尋引擎 */
export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.SITE_GATE_PASSWORD) return [];
  const now = new Date();
  return [
    { url: appUrl("/"), lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: appUrl("/alumni"), lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: appUrl("/compass"), lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: appUrl("/for-alumni"), lastModified: now, changeFrequency: "monthly", priority: 0.6 },
  ];
}

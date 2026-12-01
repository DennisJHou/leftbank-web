import type { Metadata, Viewport } from "next";
import { Noto_Sans_TC, Noto_Serif_TC } from "next/font/google";
import "./globals.css";
import { appUrl } from "@/lib/mail";

const notoSerif = Noto_Serif_TC({
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-noto-serif-tc",
  display: "swap",
  preload: false,
});
const notoSans = Noto_Sans_TC({
  weight: ["400", "500", "700"],
  variable: "--font-noto-sans-tc",
  display: "swap",
  preload: false,
});

const SITE_NAME = "臺大心理系左岸計畫";
const SITE_DESC =
  "臺大心理系左岸計畫：串起系友 × 學生 × 系上，看見系友的學思歷程、低門檻地向系友提問或約一杯咖啡，並用職涯羅盤找到自己卡在哪裡。";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: { default: `${SITE_NAME}｜系友 × 學生 × 系上`, template: `%s｜${SITE_NAME}` },
  description: SITE_DESC,
  applicationName: SITE_NAME,
  keywords: ["臺大心理系", "左岸計畫", "臺大心理系系友", "心理系學長姐", "職涯羅盤", "國立臺灣大學心理學系"],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "zh_TW",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESC,
    url: "/",
  },
  twitter: { card: "summary", title: SITE_NAME, description: SITE_DESC },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: SITE_NAME,
      alternateName: ["左岸計畫", "NTU Psychology Left Bank Project"],
      url: appUrl("/"),
      description: SITE_DESC,
      parentOrganization: { "@type": "CollegeOrUniversity", name: "國立臺灣大學心理學系", url: "https://www.psy.ntu.edu.tw/" },
    },
    { "@type": "WebSite", name: SITE_NAME, url: appUrl("/"), inLanguage: "zh-Hant" },
  ],
};

export const viewport: Viewport = {
  themeColor: "#fbfaf4",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="zh-Hant"
      data-scroll-behavior="smooth"
      className={`${notoSerif.variable} ${notoSans.variable}`}
    >
      <body className="min-h-dvh">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {children}
      </body>
    </html>
  );
}

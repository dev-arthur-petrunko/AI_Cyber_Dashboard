import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { JetBrains_Mono } from "next/font/google";
import { Space_Grotesk } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageContext";
import { Language, translations } from "@/lib/i18n";

const inter = Inter({
  subsets: ["latin", "cyrillic"],
  display: "swap",
  variable: "--font-sans",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin", "cyrillic"],
  display: "swap",
  variable: "--font-mono",
});

// Aurora: Space Grotesk — заголовки та великі числа (ТЗ). У кирилиці шрифт
// немає гліфів — fallback на Inter (--font-sans) автоматично підставить.
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
});

const LANGS: Language[] = ["uk", "en", "pl", "fr", "de"];

function getLang(): Language {
  const value = cookies().get("lang")?.value;
  return (LANGS as string[]).includes(value ?? "") ? (value as Language) : "uk";
}

export function generateMetadata(): Metadata {
  const lang = getLang();
  const description = translations[lang].meta.description;
  return {
    title: "Cyber Sentinel",
    description,
    keywords: ["cybersecurity", "threat intelligence", "Ukraine", "CVE", "DDoS", "phishing", "kibbezpeka"],
    openGraph: {
      title: "Cyber Sentinel — Real-time Threat Intelligence",
      description,
      siteName: "Cyber Sentinel",
      type: "website",
      locale: lang,
      images: [{ url: "/og.png", width: 1440, height: 900, alt: "Cyber Sentinel dashboard" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Cyber Sentinel — Real-time Threat Intelligence",
      description,
      images: ["/og.png"],
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#050505",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = getLang();
  return (
    <html lang={lang} suppressHydrationWarning className={`${inter.variable} ${jetbrains.variable} ${spaceGrotesk.variable} dark`}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  const theme = localStorage.getItem('theme');
                  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
const isDark = theme ? theme === 'dark' : true;
                document.documentElement.classList.toggle('dark', isDark);
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body>
        {/* Фон: матовий чорний без анімацій/частинок (запит власника) */}
        <LanguageProvider>
          <div className="relative z-10">
            {children}
          </div>
        </LanguageProvider>
      </body>
    </html>
  );
}

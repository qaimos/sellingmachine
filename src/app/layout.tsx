import type { Metadata } from "next";
import { Fraunces, Outfit, IBM_Plex_Mono } from "next/font/google";
import Script from "next/script";
import { getCurrentStore } from "@/lib/store/current";
import "./globals.css";

const display = Fraunces({ subsets: ["latin"], variable: "--font-display", axes: ["SOFT", "WONK", "opsz"] });
const body = Outfit({ subsets: ["latin"], variable: "--font-body" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const store = await getCurrentStore();
  const title = store?.name ?? "SellingMachine";
  return {
    title: { default: title, template: `%s · ${title}` },
    description: store?.tagline ?? "Self-hosted storefront.",
    metadataBase: store ? new URL(`https://${store.domain}`) : undefined,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await getCurrentStore();
  const rawTag = store?.analyticsTagId || process.env.ANALYTICS_TAG_ID || "";
  const tag = /^[A-Za-z0-9_-]+$/.test(rawTag) ? rawTag : "";
  return (
    <html lang="en">
      <body
        className={`${display.variable} ${body.variable} ${mono.variable}`}
        style={{
          ["--paper" as string]: store?.themeBackground,
          ["--ink" as string]: store?.themeInk,
          ["--accent" as string]: store?.themeAccent,
        }}
      >
        {children}
        {tag ? (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${tag}`} strategy="afterInteractive" />
            <Script id="gtag" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${tag}');`}
            </Script>
          </>
        ) : null}
      </body>
    </html>
  );
}

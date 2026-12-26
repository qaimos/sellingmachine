import type { Metadata } from "next";
import { Fraunces, Outfit, IBM_Plex_Mono, DM_Sans, Space_Grotesk, Libre_Baskerville, Lora } from "next/font/google";
import Script from "next/script";
import { ConsentBanner } from "@/components/consent-banner";
import { analyticsPresentation } from "@/lib/modules/analytics/present";
import { brandFor } from "@/lib/brand";
import { getCurrentStore } from "@/lib/store/current";
import "./globals.css";

const display = Fraunces({ subsets: ["latin"], variable: "--font-display", axes: ["SOFT", "WONK", "opsz"] });
const body = Outfit({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });
// Extra families used only by optional storefront design presets.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap", preload: false });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap", preload: false });
const libreBaskerville = Libre_Baskerville({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-libre-baskerville", display: "swap", preload: false });
const lora = Lora({ subsets: ["latin"], variable: "--font-lora", display: "swap", preload: false });

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const store = await getCurrentStore();
  const title = store?.name ?? "SellingMachine";
  return {
    title: { default: title, template: `%s · ${title}` },
    description: store?.tagline ?? "Online store.",
    metadataBase: store ? new URL(`https://${store.domain}`) : undefined,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await getCurrentStore();
  const analytics = store ? await analyticsPresentation(store) : { mode: "off" as const };
  const brand = brandFor(store);
  return (
    <html lang="en">
      <body
        className={`${display.variable} ${body.variable} ${mono.variable} ${dmSans.variable} ${spaceGrotesk.variable} ${libreBaskerville.variable} ${lora.variable} brand-${brand.key}`}
        style={{
          ["--paper" as string]: store?.themeBackground,
          ["--ink" as string]: store?.themeInk,
          ["--accent" as string]: store?.themeAccent,
        }}
      >
        {children}
        {analytics.mode === "legacy" ? (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${analytics.tag}`} strategy="afterInteractive" />
            <Script id="gtag" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${analytics.tag}');`}
            </Script>
          </>
        ) : null}
        {analytics.mode === "consent" ? (
          <ConsentBanner
            ga4={analytics.ga4}
            meta={analytics.meta}
            tiktok={analytics.tiktok}
            privacyHref={analytics.privacyHref}
            message={analytics.message}
            requireConsentForAnalytics={analytics.requireConsentForAnalytics}
          />
        ) : null}
      </body>
    </html>
  );
}

"use client";

import { useEffect, useState } from "react";
import { consentCookie, CONSENT_STORAGE_KEY, parseConsent, pixelsToLoad, readStoredConsent, type ConsentChoice } from "@/lib/modules/analytics/consent";

export function ConsentBanner({
  ga4,
  meta,
  tiktok,
  privacyHref,
  message,
  requireConsentForAnalytics,
}: {
  ga4: string;
  meta: string;
  tiktok: string;
  privacyHref: string;
  message: string;
  requireConsentForAnalytics: boolean;
}) {
  const [choice, setChoice] = useState<ConsentChoice>("unknown");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setChoice(readStoredConsent(document.cookie, window.localStorage.getItem(CONSENT_STORAGE_KEY)));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const pixels = pixelsToLoad({
      moduleEnabled: true,
      consent: choice,
      ga4,
      meta,
      tiktok,
      requireConsentForAnalytics,
    });
    if (pixels.ga4) injectGa4(pixels.ga4);
    if (pixels.meta) injectMeta(pixels.meta);
    if (pixels.tiktok) injectTikTok(pixels.tiktok);
  }, [ready, choice, ga4, meta, tiktok, requireConsentForAnalytics]);

  if (!ready || choice !== "unknown") return null;

  function choose(next: "accepted" | "declined") {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, next);
    document.cookie = consentCookie(next);
    setChoice(parseConsent(next));
  }

  return (
    <div className="consent" role="dialog" aria-label="Cookie consent">
      <p>
        {message} <a href={privacyHref}>Privacy policy</a>
      </p>
      <div className="nav">
        <button className="btn" type="button" onClick={() => choose("accepted")}>Accept</button>
        <button className="btn secondary" type="button" onClick={() => choose("declined")}>Decline</button>
      </div>
    </div>
  );
}

function injectGa4(id: string) {
  if (document.getElementById("sm-ga4")) return;
  const loader = document.createElement("script");
  loader.id = "sm-ga4";
  loader.async = true;
  loader.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  const inline = document.createElement("script");
  inline.id = "sm-ga4-config";
  inline.text = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(id)});`;
  document.head.append(loader, inline);
}

function injectMeta(id: string) {
  if (document.getElementById("sm-meta")) return;
  const script = document.createElement("script");
  script.id = "sm-meta";
  script.text = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(id)});fbq('track','PageView');`;
  document.head.append(script);
}

function injectTikTok(id: string) {
  if (document.getElementById("sm-tiktok")) return;
  const script = document.createElement("script");
  script.id = "sm-tiktok";
  script.text = `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=e;var n=document.createElement("script");n.type="text/javascript";n.async=!0;n.src=r+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(n,a)};ttq.load(${JSON.stringify(id)});ttq.page()}(window,document,'ttq');`;
  document.head.append(script);
}

"use client";

import { useEffect } from "react";

export function Beacon({ path, productId }: { path: string; productId?: string }) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const body = JSON.stringify({
      type: "page_view",
      path,
      productId: productId ?? null,
      referrer: document.referrer || null,
      utmSource: params.get("utm_source"),
      utmMedium: params.get("utm_medium"),
      utmCampaign: params.get("utm_campaign"),
    });
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/analytics", blob);
    else void fetch("/api/analytics", { method: "POST", headers: { "content-type": "application/json" }, body });
  }, [path, productId]);
  return null;
}

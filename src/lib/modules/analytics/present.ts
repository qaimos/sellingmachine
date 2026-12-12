import type { Store } from "@prisma/client";
import { getModuleSnapshot } from "../state";
import { analyticsConfigSchema } from "./config";
import { resolveAnalyticsIds, sanitizeMeasurementId, shouldShowConsentBanner } from "./consent";

export type AnalyticsPresentation =
  | { mode: "legacy"; tag: string }
  | {
      mode: "consent";
      ga4: string;
      meta: string;
      tiktok: string;
      privacyHref: string;
      message: string;
      requireConsentForAnalytics: boolean;
    }
  | { mode: "off" };

export async function analyticsPresentation(store: Store, env: NodeJS.ProcessEnv = process.env): Promise<AnalyticsPresentation> {
  const legacy = sanitizeMeasurementId(store.analyticsTagId || env.ANALYTICS_TAG_ID || "") || "";
  let snapshot = null;
  try {
    snapshot = await getModuleSnapshot(store.id, "analytics-compliance");
  } catch {
    snapshot = null;
  }
  if (!snapshot?.enabled) {
    return legacy ? { mode: "legacy", tag: legacy } : { mode: "off" };
  }
  const config = analyticsConfigSchema.parse(snapshot.config);
  const ids = resolveAnalyticsIds(config, { storeTag: store.analyticsTagId, envTag: env.ANALYTICS_TAG_ID });
  if (!shouldShowConsentBanner(true, ids)) return { mode: "off" };
  const privacy = config.privacyPolicyPath.startsWith("/") ? config.privacyPolicyPath : "/policies/privacy";
  return {
    mode: "consent",
    ga4: ids.ga4,
    meta: ids.meta,
    tiktok: ids.tiktok,
    privacyHref: privacy,
    message: config.bannerText,
    requireConsentForAnalytics: config.requireConsentForAnalytics,
  };
}

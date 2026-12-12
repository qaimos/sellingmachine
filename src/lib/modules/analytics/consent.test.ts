import { describe, expect, it } from "vitest";
import { consentCookie, parseConsent, pixelsToLoad, readStoredConsent, shouldShowConsentBanner } from "./consent";

describe("GDPR consent gating", () => {
  it("loads marketing pixels only after accept, and can hold GA4 until then", () => {
    const ids = { ga4: "G-TEST1234", meta: "1234567890", tiktok: "ABCDEFGH123" };
    expect(pixelsToLoad({ moduleEnabled: true, consent: "unknown", ...ids, requireConsentForAnalytics: true })).toEqual({});
    expect(pixelsToLoad({ moduleEnabled: true, consent: "declined", ...ids, requireConsentForAnalytics: true })).toEqual({});
    expect(pixelsToLoad({ moduleEnabled: true, consent: "accepted", ...ids, requireConsentForAnalytics: true })).toEqual(ids);
    expect(pixelsToLoad({ moduleEnabled: true, consent: "unknown", ...ids, requireConsentForAnalytics: false })).toEqual({ ga4: "G-TEST1234" });
    expect(pixelsToLoad({ moduleEnabled: false, consent: "accepted", ...ids, requireConsentForAnalytics: false })).toEqual({});
  });

  it("drops malformed pixel ids and remembers consent from the cookie or local storage", () => {
    expect(pixelsToLoad({
      moduleEnabled: true,
      consent: "accepted",
      ga4: "not an id",
      meta: "abc",
      tiktok: "short",
      requireConsentForAnalytics: true,
    })).toEqual({});
    expect(shouldShowConsentBanner(true, { ga4: "G-OK" })).toBe(true);
    expect(shouldShowConsentBanner(false, { ga4: "G-OK" })).toBe(false);
    expect(readStoredConsent("sm_consent=declined; other=1", "accepted")).toBe("declined");
    expect(readStoredConsent("", "accepted")).toBe("accepted");
    expect(parseConsent("maybe")).toBe("unknown");
    expect(consentCookie("accepted")).toContain("sm_consent=accepted");
  });
});

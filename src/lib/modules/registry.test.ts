import { describe, expect, it } from "vitest";
import { conversionConfigSchema } from "./conversion/config";
import { defaultModuleConfig, getModule, listModules } from "./registry";
import { projectModule } from "./present";
import { mergeSecretConfig, publicConfig, scrubSecrets } from "./secrets";
import { googleConfigFromForm } from "./forms";

describe("module registry", () => {
  it("registers all first-party modules including off-by-default supplier connectors", () => {
    expect(listModules().map((module) => module.id)).toEqual([
      "google-merchant",
      "social-feeds",
      "conversion",
      "analytics-compliance",
      "suppliers",
      "supplier-aliexpress",
      "supplier-printful",
      "supplier-printify",
      "supplier-gelato",
    ]);
    for (const module of listModules()) {
      expect(module.name.length).toBeGreaterThan(0);
      expect(module.configSchema.parse({})).toBeTruthy();
    }
    for (const id of ["supplier-aliexpress", "supplier-printful", "supplier-printify", "supplier-gelato"]) {
      expect(getModule(id)?.defaultEnabled).toBe(false);
    }
  });

  it("keeps every conversion rule off unless a store turns it on", () => {
    const conversion = getModule("conversion");
    expect(conversion?.defaultEnabled).toBe(false);
    const config = conversionConfigSchema.parse(defaultModuleConfig("conversion"));
    expect(config.quantityBreaks.enabled).toBe(false);
    expect(config.bundles.enabled).toBe(false);
    expect(config.upsells.enabled).toBe(false);
    expect(config.quantityBreaks.tiers).toEqual([]);
  });

  it("redacts saved secrets across modules and keeps them when the form leaves the field blank", () => {
    const module = getModule("google-merchant");
    expect(module).toBeTruthy();
    const stored = {
      merchantId: "123",
      serviceAccountEmail: "merchant@example.com",
      serviceAccountPrivateKey: "-----BEGIN PRIVATE KEY-----\nsecret\n-----END PRIVATE KEY-----",
    };
    const merged = mergeSecretConfig(stored, { ...stored, serviceAccountPrivateKey: "" }, module!.secretFields);
    expect(merged.serviceAccountPrivateKey).toBe(stored.serviceAccountPrivateKey);
    const view = projectModule(module!, {
      enabled: true,
      configJson: JSON.stringify(stored),
      updatedAt: new Date("2026-12-12T00:00:00Z"),
      lastSyncAt: null,
      lastStatus: null,
    });
    expect(JSON.stringify(view)).not.toContain("BEGIN PRIVATE KEY");
    expect(view.secretsConfigured.serviceAccountPrivateKey).toBe(true);
    expect(view.config.serviceAccountEmail).toBe("merchant@example.com");
    expect(publicConfig(stored, ["serviceAccountPrivateKey"]).config.serviceAccountPrivateKey).toBe("");
    const scrubbed = JSON.stringify(
      scrubSecrets({
        aliexpressAppSecret: "sec-1",
        appSecret: "sec-2",
        accessToken: "tok-1",
        refreshToken: "ref-1",
        apiToken: "pf-tok",
        apiKey: "gel-key",
      }),
    );
    for (const secret of ["sec-1", "sec-2", "tok-1", "ref-1", "pf-tok", "gel-key"]) {
      expect(scrubbed).not.toContain(secret);
    }
  });

  it("rejects a service account paste that is not JSON without echoing the body", () => {
    const form = new FormData();
    form.set("serviceAccountJson", "not-json -----BEGIN PRIVATE KEY----- secret");
    const parsed = googleConfigFromForm(form);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).not.toContain("BEGIN PRIVATE KEY");
  });
});

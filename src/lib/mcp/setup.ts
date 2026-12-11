import { screenCopy } from "../ai/screen";

export type StoreConfigPatch = {
  name?: string;
  domain?: string;
  tagline?: string;
  currency?: string;
  shippingFlatCents?: number;
  freeShippingThresholdCents?: number | null;
  shipToCountries?: string;
  policyShipping?: string;
  policyReturns?: string;
  policyPrivacy?: string;
  policyTerms?: string;
  themeAccent?: string;
};

export type LaunchCheck = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  next: string;
};

export type LaunchChecklist = {
  readyToCharge: boolean;
  storeName: string;
  productCount: number;
  activeProductCount: number;
  feedUrl: string;
  items: LaunchCheck[];
};

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function policyTemplates(storeName: string): {
  policyShipping: string;
  policyReturns: string;
  policyPrivacy: string;
  policyTerms: string;
} {
  const name = storeName.trim() || "This store";
  return {
    policyShipping: `${name} charges a flat shipping rate in the store currency. Shipping is free once the order reaches the free-shipping threshold shown on the product page. Delivery time depends on the supplier and the destination country. This is a starter policy. Replace it with your own before you advertise the store.`,
    policyReturns: `${name} accepts a return request within 30 days of delivery when the item is unused. Email the address on your receipt and include the order number. This is a starter policy. Replace it with your own before you advertise the store.`,
    policyPrivacy: `${name} stores the email, shipping address, and pages needed to fulfill an order and to see which products sell. It does not sell that information. Payments are handled by Stripe. This is a starter policy. Replace it with your own before you advertise the store.`,
    policyTerms: `Prices are shown in the store currency. Payment is collected by Stripe. ${name} is responsible for the accuracy of product descriptions. This is a starter policy. Replace it with your own before you advertise the store.`,
  };
}

export function parseStoreConfig(args: Record<string, unknown>, currentName: string): { ok: true; patch: StoreConfigPatch } | { ok: false; error: string } {
  const patch: StoreConfigPatch = {};
  if (typeof args.name === "string" && args.name.trim()) patch.name = args.name.trim().slice(0, 80);
  if (typeof args.tagline === "string" && args.tagline.trim()) patch.tagline = args.tagline.trim().slice(0, 180);
  if (args.domain != null) {
    const domain = normalizeDomain(args.domain);
    if (!domain) return { ok: false, error: "domain must be a hostname, such as shop.example.com." };
    patch.domain = domain;
  }
  if (args.currency != null) {
    const currency = String(args.currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: "currency must be a 3-letter code. USD is the default." };
    patch.currency = currency;
  }
  const shipping = centsFrom(args.shippingFlatCents, args.shippingFlatDollars ?? args.shippingRate);
  if (shipping.error) return { ok: false, error: shipping.error };
  if (shipping.cents != null) patch.shippingFlatCents = shipping.cents;
  if (args.freeShippingThresholdCents === null || args.freeShippingThresholdDollars === null || args.freeShippingThreshold === null) {
    patch.freeShippingThresholdCents = null;
  } else {
    const threshold = centsFrom(args.freeShippingThresholdCents, args.freeShippingThresholdDollars ?? args.freeShippingThreshold);
    if (threshold.error) return { ok: false, error: threshold.error };
    if (threshold.cents != null) patch.freeShippingThresholdCents = threshold.cents;
  }
  if (args.shipToCountries != null || args.shipTo != null) {
    const countries = normalizeCountries(args.shipToCountries ?? args.shipTo);
    if (!countries) return { ok: false, error: "shipToCountries must be ISO codes such as US, CA, GB." };
    patch.shipToCountries = countries;
  }
  const accent = args.themeAccent ?? args.accent;
  if (accent != null) {
    const colour = String(accent).trim();
    if (!HEX.test(colour)) return { ok: false, error: "themeAccent must be a hex colour such as #d8431a." };
    patch.themeAccent = colour.toLowerCase();
  }
  const templates = policyTemplates(patch.name || currentName);
  const policies = args.policies;
  if (policies === true || policies === "template") {
    Object.assign(patch, templates);
  } else if (policies && typeof policies === "object") {
    const source = policies as Record<string, unknown>;
    const fields = [
      ["shipping", "policyShipping"],
      ["returns", "policyReturns"],
      ["privacy", "policyPrivacy"],
      ["terms", "policyTerms"],
    ] as const;
    for (const [key, target] of fields) {
      const value = source[key];
      if (value == null || value === true) {
        patch[target] = templates[target];
        continue;
      }
      if (typeof value !== "string" || !value.trim()) continue;
      const screened = screenCopy(value);
      if (!screened.ok) return { ok: false, error: `Policy "${key}" was rejected: ${screened.violations.join(", ")}. Use only factual text.` };
      patch[target] = value.trim().slice(0, 4000);
    }
  }
  if (Object.keys(patch).length === 0) {
    return { ok: false, error: "Pass at least one of name, domain, tagline, currency, shipping, shipToCountries, policies, or themeAccent." };
  }
  const screened = screenCopy([patch.name, patch.tagline].filter(Boolean).join("\n"));
  if (!screened.ok) return { ok: false, error: `Store copy was rejected: ${screened.violations.join(", ")}.` };
  return { ok: true, patch };
}

export function buildLaunchChecklist(input: {
  origin: string;
  storeName: string;
  domain: string;
  productCount: number;
  activeProductCount: number;
  stripeConfigured: boolean;
  stripeWebhookConfigured: boolean;
  cjConfigured: boolean;
  resendConfigured: boolean;
  emailFromConfigured: boolean;
  googleMerchantPushConfigured: boolean;
  adminPasswordConfigured: boolean;
}): LaunchChecklist {
  const origin = input.origin.replace(/\/$/, "");
  const feedUrl = `${origin}/feeds/google.xml`;
  const items: LaunchCheck[] = [
    {
      id: "stripe",
      label: "Stripe secret key",
      ok: input.stripeConfigured,
      detail: input.stripeConfigured ? "STRIPE_SECRET_KEY is set." : "STRIPE_SECRET_KEY is missing.",
      next: input.stripeConfigured
        ? "Checkout can create a Stripe session."
        : "Add STRIPE_SECRET_KEY in the host environment (a restricted rk_ key with Checkout Sessions write), then restart.",
    },
    {
      id: "stripe_webhook",
      label: "Stripe webhook",
      ok: input.stripeWebhookConfigured,
      detail: input.stripeWebhookConfigured ? "STRIPE_WEBHOOK_SECRET is set." : "STRIPE_WEBHOOK_SECRET is missing.",
      next: input.stripeWebhookConfigured
        ? `Webhook endpoint: ${origin}/api/stripe/webhook`
        : `In Stripe, subscribe checkout.session.completed, checkout.session.async_payment_succeeded, and checkout.session.async_payment_failed to ${origin}/api/stripe/webhook and set STRIPE_WEBHOOK_SECRET.`,
    },
    {
      id: "cj",
      label: "CJ Dropshipping",
      ok: input.cjConfigured,
      detail: input.cjConfigured ? "CJ_API_KEY is set." : "CJ_API_KEY is missing.",
      next: input.cjConfigured
        ? "Call import_cj_product with a CJ product id. Orders are created without spending CJ balance unless CJ_PAY_TYPE=2."
        : "Optional. Add CJ_API_KEY to import supplier products, or create products with create_product.",
    },
    {
      id: "resend",
      label: "Resend email",
      ok: input.resendConfigured && input.emailFromConfigured,
      detail: input.resendConfigured && input.emailFromConfigured ? "RESEND_API_KEY and EMAIL_FROM are set." : "Resend is not ready.",
      next: input.resendConfigured && input.emailFromConfigured
        ? "Order and tracking mail will send after payment."
        : "Optional for a first preview. Set RESEND_API_KEY and EMAIL_FROM on a domain you verified before real orders.",
    },
    {
      id: "google_feed",
      label: "Google Merchant feed",
      ok: input.productCount > 0,
      detail: feedUrl,
      next: input.productCount > 0
        ? input.googleMerchantPushConfigured
          ? "Submit the feed URL in Merchant Center, or push with the Content API credentials already set."
          : "Submit this feed URL in Google Merchant Center. Content API push stays off until GOOGLE_MERCHANT_ID and the service account are set."
        : "Add at least one product, then submit this feed URL in Merchant Center.",
    },
    {
      id: "products",
      label: "Products",
      ok: input.productCount > 0,
      detail: `${input.productCount} products, ${input.activeProductCount} active.`,
      next: input.productCount > 0 ? "Call generate_seo_copy for each product you want rewritten." : "Call import_cj_product or create_product.",
    },
    {
      id: "admin",
      label: "Admin password",
      ok: input.adminPasswordConfigured,
      detail: input.adminPasswordConfigured ? "ADMIN_PASSWORD is set." : "ADMIN_PASSWORD is missing.",
      next: input.adminPasswordConfigured ? `Sign in at ${origin}/admin.` : "Set ADMIN_PASSWORD so a person can approve the queue.",
    },
  ];
  return {
    readyToCharge: input.stripeConfigured && input.stripeWebhookConfigured && input.activeProductCount > 0,
    storeName: input.storeName,
    productCount: input.productCount,
    activeProductCount: input.activeProductCount,
    feedUrl,
    items,
  };
}

export function storeOrigin(domain: string): string {
  const host = domain.trim().toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) return `http://${host}:3000`;
  return `https://${host}`;
}

function centsFrom(cents: unknown, dollars: unknown): { cents?: number; error?: string } {
  if (cents == null && dollars == null) return {};
  if (typeof cents === "number" && Number.isInteger(cents) && cents >= 0) return { cents };
  if (typeof dollars === "number" && Number.isFinite(dollars) && dollars >= 0) return { cents: Math.round(dollars * 100) };
  return { error: "Shipping amounts must be non-negative cents (integers) or dollars (numbers)." };
}

function normalizeDomain(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const host = value.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").split("/")[0]?.split(":")[0] ?? "";
  if (!/^[a-z0-9.-]+$/.test(host) || !host.includes(".") && host !== "localhost") return null;
  return host;
}

function normalizeCountries(value: unknown): string | null {
  const raw = Array.isArray(value) ? value.join(",") : typeof value === "string" ? value : "";
  const codes = raw.split(/[\s,]+/).map((code) => code.trim().toUpperCase()).filter(Boolean);
  if (!codes.length || codes.some((code) => !/^[A-Z]{2}$/.test(code))) return null;
  return [...new Set(codes)].join(",");
}

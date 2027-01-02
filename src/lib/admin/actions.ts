"use server";

import { redirect } from "next/navigation";
import { clearAdminCookie, flashApiKey, generateApiKey, setAdminCookie, STORE_COOKIE } from "../auth";
import { cookies } from "next/headers";
import { db } from "../db";
import { importSupplierProduct } from "../catalog/import";
import { syncStoreStock } from "../jobs/run";
import { slugify } from "../money";
import { minimumPriceCents } from "../profit";
import { decidePriceChange } from "../guardrails";
import { templateCopy } from "../ai/generate";
import { applySuggestion, rejectSuggestion } from "../suggestions/apply";
import { runStoreMerchantSync } from "../modules/google-merchant/run";
import { emailOrder } from "../orders/commit";
import { getAdminStore, shipTo } from "../store/current";
import { headers } from "next/headers";
import { requestOrigin } from "../host";
import { applyThemeChoice } from "../storefront/theme-store";
import { isThemeChoice } from "../storefront/themes";
import { adminAuthed } from "../auth";
import { parseRefundAmount, REFUNDABLE_STATUSES } from "../orders/refund";
import { refundOrderForStore } from "../orders/refund-service";

async function requireStore() {
  const store = await getAdminStore();
  if (!store) redirect("/admin/login");
  return store;
}

export async function login(formData: FormData) {
  const password = String(formData.get("password") || "");
  if (!process.env.ADMIN_PASSWORD || password !== process.env.ADMIN_PASSWORD) {
    redirect("/admin/login?error=1");
  }
  await setAdminCookie();
  redirect("/admin");
}

export async function logout() {
  await clearAdminCookie();
  redirect("/admin/login");
}

export async function selectStore(formData: FormData) {
  const jar = await cookies();
  jar.set(STORE_COOKIE, String(formData.get("storeId") || ""), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  redirect("/admin");
}

export async function createStore(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  const domain = String(formData.get("domain") || "").trim().toLowerCase();
  if (!name || !domain) redirect("/admin/stores?error=1");
  await db().store.create({
    data: {
      name,
      slug: slugify(name),
      domain,
      tagline: String(formData.get("tagline") || "A new store."),
      currency: "USD",
      shippingFlatCents: 695,
      freeShippingThresholdCents: 7500,
      shipToCountries: "US",
      policyShipping: "Replace this shipping policy before you sell.",
      policyReturns: "Replace this returns policy before you sell.",
      policyPrivacy: "Replace this privacy policy before you sell.",
      policyTerms: "Replace these terms before you sell.",
    },
  });
  redirect("/admin/stores");
}

export async function saveSettings(formData: FormData) {
  const store = await requireStore();
  const feeBps = clamp(Number(formData.get("paymentFeeBps")), 0, 9999, store.paymentFeeBps);
  await db().store.update({
    where: { id: store.id },
    data: {
      name: String(formData.get("name") || store.name),
      tagline: String(formData.get("tagline") || store.tagline),
      domain: String(formData.get("domain") || store.domain).toLowerCase(),
      aliases: String(formData.get("aliases") || ""),
      shippingFlatCents: Math.max(0, Number(formData.get("shippingFlatCents")) || 0),
      freeShippingThresholdCents: formData.get("freeShippingThresholdCents") ? Number(formData.get("freeShippingThresholdCents")) : null,
      shipToCountries: String(formData.get("shipToCountries") || "US").toUpperCase(),
      themeBackground: String(formData.get("themeBackground") || store.themeBackground),
      themeInk: String(formData.get("themeInk") || store.themeInk),
      themeAccent: String(formData.get("themeAccent") || store.themeAccent),
      supportEmail: String(formData.get("supportEmail") || "") || null,
      analyticsTagId: String(formData.get("analyticsTagId") || "") || null,
      paymentFeeBps: feeBps,
      paymentFixedFeeCents: Math.max(0, Number(formData.get("paymentFixedFeeCents")) || 0),
      minProfitCents: Math.max(0, Number(formData.get("minProfitCents")) || 0),
      retireAfterViews: Math.max(1, Number(formData.get("retireAfterViews")) || 200),
      neverPriceBelowCost: formData.get("neverPriceBelowCost") === "on",
      requireApprovalForPrice: formData.get("requireApprovalForPrice") === "on",
      requireApprovalForAdSpend: formData.get("requireApprovalForAdSpend") === "on",
      blockAutomaticDiscounts: formData.get("blockAutomaticDiscounts") === "on",
      autoHideOutOfStock: formData.get("autoHideOutOfStock") === "on",
      policyShipping: String(formData.get("policyShipping") || store.policyShipping),
      policyReturns: String(formData.get("policyReturns") || store.policyReturns),
      policyPrivacy: String(formData.get("policyPrivacy") || store.policyPrivacy),
      policyTerms: String(formData.get("policyTerms") || store.policyTerms),
    },
  });
  redirect("/admin/settings?saved=1");
}

export async function applyStorefrontTheme(formData: FormData) {
  const store = await requireStore();
  const choice = String(formData.get("theme") || "");
  if (!isThemeChoice(choice)) redirect("/admin/settings?message=Pick+a+storefront+design.");
  await applyThemeChoice(store, choice);
  redirect("/admin/settings?saved=1");
}

export async function createApiKey(formData: FormData) {
  const store = await requireStore();
  const scope = formData.get("scope") === "owner" ? "owner" : "admin";
  const key = generateApiKey(scope);
  await db().apiKey.create({
    data: { storeId: store.id, name: String(formData.get("name") || `${scope} key`), prefix: key.prefix, hash: key.hash, scope },
  });
  await flashApiKey(key.token);
  redirect("/admin/settings");
}

export async function createProduct(formData: FormData) {
  const store = await requireStore();
  const title = String(formData.get("title") || "").trim();
  const priceCents = Number(formData.get("priceCents"));
  const costCents = Number(formData.get("costCents"));
  const floor = minimumPriceCents({
    supplierLandedCostCents: costCents,
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
  });
  if (store.neverPriceBelowCost && priceCents < floor) redirect(`/admin/products/new?error=${encodeURIComponent(`Price must be at least ${floor} cents.`)}`);
  const copy = templateCopy({ title, description: String(formData.get("description") || ""), variantTitles: ["Default"], shipTo: shipTo(store), brand: store.name });
  const slugBase = slugify(title);
  let slug = slugBase;
  let n = 2;
  while (await db().product.findUnique({ where: { storeId_slug: { storeId: store.id, slug } } })) {
    slug = `${slugBase}-${n}`;
    n += 1;
  }
  await db().product.create({
    data: {
      storeId: store.id,
      slug,
      title: copy.title,
      description: copy.description,
      seoTitle: String(formData.get("seoTitle") || copy.seoTitle),
      seoDescription: String(formData.get("seoDescription") || copy.seoDescription),
      brand: String(formData.get("brand") || store.name),
      status: "active",
      images: { create: [{ url: String(formData.get("image") || "/products/mug.png"), alt: title, position: 0 }] },
      variants: { create: [{ sku: String(formData.get("sku") || slug), title: "Default", priceCents, costCents, stock: Number(formData.get("stock") || 0) }] },
      metric: { create: {} },
    },
  });
  redirect("/admin/products");
}

export async function saveProduct(formData: FormData) {
  const store = await requireStore();
  const id = String(formData.get("id") || "");
  const product = await db().product.findFirst({ where: { id, storeId: store.id }, include: { variants: true } });
  if (!product) redirect("/admin/products");
  const nextStatus = String(formData.get("status") || product.status);
  if (
    nextStatus === "active" &&
    product.supplierConnector === "quick-setup" &&
    product.variants.every((variant) => {
      const price = Number(formData.get(`price-${variant.id}`));
      const cents = Number.isInteger(price) ? price : variant.priceCents;
      return cents <= 0;
    })
  ) {
    redirect(`/admin/products/${id}?error=${encodeURIComponent("Set a price above zero before publishing this draft.")}`);
  }
  await db().product.update({
    where: { id },
    data: {
      title: String(formData.get("title") || product.title),
      description: String(formData.get("description") || product.description),
      seoTitle: String(formData.get("seoTitle") || product.seoTitle),
      seoDescription: String(formData.get("seoDescription") || product.seoDescription),
      brand: String(formData.get("brand") || product.brand),
      printFileUrl: String(formData.get("printFileUrl") || "").trim() || null,
      printPlacement: String(formData.get("printPlacement") || "").trim() || null,
      status: nextStatus,
    },
  });
  for (const variant of product.variants) {
    const price = Number(formData.get(`price-${variant.id}`));
    const stock = Number(formData.get(`stock-${variant.id}`));
    const cost = Number(formData.get(`cost-${variant.id}`));
    if (!Number.isInteger(price)) continue;
    const floor = minimumPriceCents({
      supplierLandedCostCents: Number.isInteger(cost) ? cost : variant.costCents,
      paymentFeeBps: store.paymentFeeBps,
      paymentFixedFeeCents: store.paymentFixedFeeCents,
      minProfitCents: store.minProfitCents,
      shippingFlatCents: store.shippingFlatCents,
      freeShippingThresholdCents: store.freeShippingThresholdCents,
    });
    const decision = decidePriceChange({
      currentCents: variant.priceCents,
      nextCents: price,
      floorCents: floor,
      scope: "owner",
      neverPriceBelowCost: store.neverPriceBelowCost,
      requireApprovalForPrice: false,
    });
    if (decision === "reject") {
      redirect(`/admin/products/${id}?error=${encodeURIComponent("A variant price is below cost plus the minimum profit.")}`);
    }
    await db().variant.update({
      where: { id: variant.id },
      data: {
        priceCents: price,
        stock: Number.isInteger(stock) ? stock : variant.stock,
        costCents: Number.isInteger(cost) ? cost : variant.costCents,
        printFileUrl: String(formData.get(`printFileUrl-${variant.id}`) || "").trim() || null,
      },
    });
  }
  redirect(`/admin/products/${id}?saved=1`);
}

export async function importProduct(formData: FormData) {
  const store = await requireStore();
  const connector = String(formData.get("connector") || "cj");
  const externalId = String(formData.get("externalId") || "").trim();
  try {
    await importSupplierProduct(store.id, connector, externalId);
  } catch (error) {
    redirect(`/admin/products/import?error=${encodeURIComponent(error instanceof Error ? error.message : "Import failed")}`);
  }
  redirect("/admin/products");
}

export async function syncStock() {
  const store = await requireStore();
  await syncStoreStock(store.id);
  redirect("/admin/products?synced=1");
}

export async function resolveSuggestion(formData: FormData) {
  const store = await requireStore();
  const id = String(formData.get("id") || "");
  const decision = String(formData.get("decision") || "");
  const result = decision === "approve" ? await applySuggestion(store.id, id) : await rejectSuggestion(store.id, id);
  redirect(`/admin/suggestions?message=${encodeURIComponent(result.error || (decision === "approve" ? "Approved." : "Rejected."))}`);
}

export async function pushFeed() {
  const store = await requireStore();
  const headerList = await headers();
  const result = await runStoreMerchantSync(store.id, requestOrigin(headerList));
  const message = result.ok ? `Pushed ${result.pushedCount}. ${result.errors.join(" ")}` : result.reason || "Sync failed.";
  redirect(`/admin/settings?message=${encodeURIComponent(message)}`);
}

export async function saveTracking(formData: FormData) {
  const store = await requireStore();
  const id = String(formData.get("id") || "");
  const order = await db().order.findFirst({ where: { id, storeId: store.id } });
  if (!order) redirect("/admin/orders");
  const trackingNumber = String(formData.get("trackingNumber") || "").trim();
  const trackingUrl = String(formData.get("trackingUrl") || "").trim();
  const carrier = String(formData.get("carrier") || "").trim();
  await db().order.update({
    where: { id },
    data: {
      trackingNumber: trackingNumber || null,
      trackingUrl: trackingUrl || null,
      carrier: carrier || null,
      ...(trackingNumber && (order.status === "paid" || order.status === "fulfilled") ? { status: "fulfilled" } : {}),
    },
  });
  if (trackingNumber) {
    const headerList = await headers();
    await emailOrder(id, requestOrigin(headerList), "shipping");
  }
  redirect(`/admin/orders/${id}?saved=1`);
}

function clamp(value: number, min: number, max: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Cancel & refund from the admin order page. Without confirm=yes it only shows the
 * confirmation step; with confirm=yes it refunds through Stripe and cancels the supplier order.
 */
export async function cancelAndRefund(formData: FormData) {
  if (!(await adminAuthed())) redirect("/admin/login");
  const store = await requireStore();
  const id = String(formData.get("id") || "");
  const amountRaw = String(formData.get("amount") || "").trim();
  const reason = String(formData.get("reason") || "").trim().slice(0, 500);
  const back = (params: Record<string, string>) => `/admin/orders/${encodeURIComponent(id)}?${new URLSearchParams(params).toString()}`;
  const order = await db().order.findFirst({ where: { id, storeId: store.id } });
  if (!order) redirect("/admin/orders");
  const parsed = parseRefundAmount(amountRaw);
  if (!parsed.ok) redirect(back({ refundError: parsed.error, reason }));
  const amountText = parsed.amountCents == null ? "" : (parsed.amountCents / 100).toFixed(2);
  if (formData.get("confirm") !== "yes") {
    if (!REFUNDABLE_STATUSES.includes(order.status)) redirect(back({ refundError: `Order ${order.number} is ${order.status}, so there is no payment to refund.` }));
    const remaining = order.totalCents - order.refundedCents;
    const amount = parsed.amountCents ?? remaining;
    if (amount <= 0 || amount > remaining) redirect(back({ refundError: "The refund amount must be more than zero and no more than the amount still refundable.", reason }));
    redirect(back({ refundConfirm: "1", amount: (amount / 100).toFixed(2), reason }));
  }
  const headerList = await headers();
  const result = await refundOrderForStore({
    storeId: store.id,
    orderId: order.id,
    amountCents: parsed.amountCents,
    reason,
    origin: requestOrigin(headerList),
  });
  if (!result.ok) redirect(back({ refundError: result.error, amount: amountText, reason }));
  redirect(back({
    refunded: String(result.amountCents),
    ...(result.warning ? { refundWarning: result.warning } : {}),
    ...(result.emailError ? { refundEmailError: result.emailError } : {}),
  }));
}

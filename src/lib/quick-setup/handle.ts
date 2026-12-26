import { hostsFor, normalizeHost } from "../host";
import { slugify } from "../money";
import { isProtectedStore, assertStoreWritable, chooseDomain, assertQuickSetupSession } from "./access";
import { decryptSecret, encryptSecret } from "./crypto";
import { emptyConfig, publicState, type QuickConfig, type QuickPublicState } from "./config";
import { completeShop, shopPrompt } from "./complete";
import { countryByCode, isCurrencyCode } from "./countries";
import { mockAiEnabled, mockShopJson } from "./mock";
import { planShop, type ShopAnswers, type ShopPlan } from "./plan";
import { isProviderId, providerById } from "./providers";
import { lookById } from "./presets";
import { shellStoreInput, storeForHost, type QuickRepo, type StoreRow } from "./repo";
import { screenShopCopy } from "./screen";
import { keyShapeError, validateProviderKey } from "./validate-key";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type QuickResponse = {
  status: number;
  body: QuickPublicState & { ok: boolean; error?: string };
  storeId?: string;
};

function fail(status: number, error: string, state?: QuickPublicState): QuickResponse {
  return {
    status,
    body: {
      ok: false,
      error,
      configured: false,
      provider: null,
      model: null,
      description: "",
      shopName: "",
      country: "",
      currency: "USD",
      look: "linen",
      generated: false,
      previewHref: null,
      bound: false,
      ...state,
    },
  };
}

function foreignCount(products: { status: string; supplierConnector: string | null }[]): number {
  return products.filter((product) => !(product.status === "draft" && product.supplierConnector === "quick-setup")).length;
}

function previewHref(store: StoreRow, host: string): string {
  const current = normalizeHost(host.split(",")[0] || "");
  const ownsHost = hostsFor(store).includes(current);
  const path = ownsHost ? "/" : `/shops/${store.slug}`;
  return `${path}?setup=1`;
}

async function stateFor(repo: QuickRepo, store: StoreRow | null, config: QuickConfig | null, host: string): Promise<QuickPublicState> {
  if (!store || !config) return publicState(null, null);
  return publicState(config, config.generatedAt ? previewHref(store, host) : null);
}

async function writableStore(repo: QuickRepo, storeId: string | null, authed: boolean): Promise<
  { ok: true; store: StoreRow; config: QuickConfig } | { ok: false; response: QuickResponse }
> {
  if (!storeId) return { ok: false, response: fail(404, "Save an AI key before generating a shop.") };
  const store = (await repo.stores()).find((item) => item.id === storeId) ?? null;
  if (!store) return { ok: false, response: fail(404, "That Quick setup shop is no longer there.") };
  const config = await repo.config(store.id);
  const decision = assertStoreWritable({
    authed,
    store,
    origin: config?.origin ?? null,
    orderCount: await repo.orders(store.id),
    foreignProductCount: foreignCount(await repo.products(store.id)),
  });
  if (!decision.ok) return { ok: false, response: fail(decision.status, decision.error) };
  if (!config) return { ok: false, response: fail(403, "Quick setup cannot change this store.") };
  return { ok: true, store, config };
}

function readAnswers(body: Record<string, unknown>): { ok: true; answers: ShopAnswers } | { ok: false; error: string } {
  const description = typeof body.description === "string" ? body.description.replace(/\s+/g, " ").trim() : "";
  const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const country = typeof body.country === "string" ? body.country.trim().toUpperCase() : "";
  const currency = typeof body.currency === "string" ? body.currency.trim().toUpperCase() : "";
  const look = typeof body.look === "string" ? body.look.trim() : "";
  if (description.length < 8 || description.length > 600) return { ok: false, error: "Describe the shop in one or two sentences." };
  const described = screenShopCopy(description);
  if (!described.ok) return { ok: false, error: "Describe the shop without rankings, reviews, or medical claims." };
  if (name && !screenShopCopy(name).ok) return { ok: false, error: "Use a shop name without rankings or sales claims." };
  if (!countryByCode(country)) return { ok: false, error: "Pick a country from the list." };
  if (!isCurrencyCode(currency)) return { ok: false, error: "Pick a currency from the list." };
  if (!lookById(look)) return { ok: false, error: "Pick a look." };
  return { ok: true, answers: { description, name, country, currency, look } };
}

async function nextSlug(name: string, repo: QuickRepo, selfId: string): Promise<string> {
  const stores = await repo.stores();
  const taken = new Set(stores.filter((store) => store.id !== selfId).map((store) => store.slug));
  let root = slugify(name);
  if (isProtectedStore({ slug: root, domain: "unused.example" })) root = `${root}-shop`;
  let slug = root;
  let n = 2;
  while (taken.has(slug)) slug = `${root}-${n++}`;
  return slug;
}

async function generateCopy(input: {
  config: QuickConfig;
  answers: ShopAnswers;
  env: NodeJS.ProcessEnv;
  fetchImpl: FetchLike;
}): Promise<{ ok: true; raw: string } | { ok: false; error: string }> {
  if (mockAiEnabled(input.env)) return { ok: true, raw: mockShopJson(input.answers) };
  let apiKey = "";
  try {
    apiKey = decryptSecret(input.config.keyCipher, input.env);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not read the saved AI key." };
  }
  const run = (problems?: string[]) =>
    completeShop({
      provider: input.config.provider,
      model: input.config.model,
      apiKey,
      prompt: shopPrompt(input.answers, problems),
      fetchImpl: input.fetchImpl,
    });
  try {
    const first = await run();
    const planned = planShop(first, input.answers);
    if (planned.ok) return { ok: true, raw: first };
    const second = await run(planned.violations);
    return { ok: true, raw: second };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("AI provider returned") || message.includes("empty response")) {
      return { ok: false, error: "The AI provider did not return a shop. Try again." };
    }
    return { ok: false, error: "The AI provider did not return a shop. Try again." };
  }
}

function applyPlanPatch(store: StoreRow, plan: ShopPlan, binding: { domain: string; aliases: string } | null, slug: string | null): Partial<StoreRow> {
  return {
    ...(slug ? { slug } : {}),
    ...(binding ? { domain: binding.domain, aliases: binding.aliases } : {}),
    name: plan.store.name,
    tagline: plan.store.tagline,
    currency: plan.store.currency,
    shipToCountries: plan.store.shipToCountries,
    shippingFlatCents: plan.store.shippingFlatCents,
    freeShippingThresholdCents: plan.store.freeShippingThresholdCents,
    themeBackground: plan.store.themeBackground,
    themeInk: plan.store.themeInk,
    themeAccent: plan.store.themeAccent,
    policyShipping: plan.store.policyShipping,
    policyReturns: plan.store.policyReturns,
    policyPrivacy: plan.store.policyPrivacy,
    policyTerms: plan.store.policyTerms,
  };
}

export async function handleQuickSetup(input: {
  authed: boolean;
  method: "GET" | "POST";
  body: unknown;
  host: string;
  storeId: string | null;
  env: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  repo: QuickRepo;
}): Promise<QuickResponse> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const session = assertQuickSetupSession(input.authed);
  if (!session.ok) return fail(session.status, session.error);

  if (input.method === "GET") {
    const found = input.storeId ? (await input.repo.stores()).find((store) => store.id === input.storeId) ?? null : null;
    const config = found ? await input.repo.config(found.id) : null;
    if (!found || !config || config.origin !== "quick-setup" || isProtectedStore(found)) {
      return { status: 200, body: { ok: true, ...publicState(null, null) } };
    }
    const state = await stateFor(input.repo, found, config, input.host);
    return { status: 200, body: { ok: true, ...state }, storeId: found.id };
  }

  const body = input.body && typeof input.body === "object" && !Array.isArray(input.body) ? (input.body as Record<string, unknown>) : null;
  const action = typeof body?.action === "string" ? body.action : "";
  if (!body || !action) return fail(400, "Choose a Quick setup action.");

  if (action === "save-key") {
    const provider = typeof body.provider === "string" ? body.provider : "";
    const apiKey = typeof body.apiKey === "string" ? body.apiKey : "";
    const modelInput = typeof body.model === "string" ? body.model.trim().slice(0, 120) : "";
    if (!isProviderId(provider)) return fail(400, "Pick OpenRouter, OpenAI, or Anthropic.");
    const known = providerById(provider);
    const model = modelInput || known?.defaultModel || "";
    if (!model) return fail(400, "Enter a model name.");
    const shape = keyShapeError(apiKey);
    if (shape) return fail(400, shape);
    if (!mockAiEnabled(input.env)) {
      const checked = await validateProviderKey({ provider, apiKey, fetchImpl });
      if (!checked.ok) return fail(400, checked.error);
    }
    let cipher = "";
    try {
      cipher = encryptSecret(apiKey.trim(), input.env);
    } catch (error) {
      return fail(400, error instanceof Error ? error.message : "Could not store the AI key.");
    }
    const existing = await writableStore(input.repo, input.storeId, true);
    let store: StoreRow;
    let config: QuickConfig;
    if (existing.ok) {
      store = existing.store;
      config = { ...existing.config, provider, model, keyCipher: cipher };
    } else {
      store = await input.repo.createStore(shellStoreInput());
      config = emptyConfig(provider, model, cipher);
    }
    if (isProtectedStore(store)) return fail(403, "Quick setup cannot change this store.");
    await input.repo.saveConfig(store.id, config);
    const state = await stateFor(input.repo, store, config, input.host);
    return { status: 200, body: { ok: true, ...state }, storeId: store.id };
  }

  if (action === "reset") {
    const existing = await writableStore(input.repo, input.storeId, true);
    if (!existing.ok) return existing.response;
    await input.repo.clearDrafts(existing.store.id);
    const config: QuickConfig = {
      ...existing.config,
      description: "",
      shopName: "",
      heroHeadline: "",
      heroSub: "",
      about: "",
      generatedAt: "",
      bound: false,
    };
    await input.repo.saveConfig(existing.store.id, config);
    if (existing.store.domain.endsWith(".shop.local")) {
      await input.repo.updateStore(existing.store.id, {
        name: "New shop",
        tagline: "Draft shop. Nothing here is for sale yet.",
      });
    }
    const store = (await input.repo.stores()).find((item) => item.id === existing.store.id) ?? existing.store;
    const state = await stateFor(input.repo, store, config, input.host);
    return { status: 200, body: { ok: true, ...state }, storeId: store.id };
  }

  if (action === "generate") {
    const answers = readAnswers(body);
    if (!answers.ok) return fail(400, answers.error);
    const existing = await writableStore(input.repo, input.storeId, true);
    if (!existing.ok) return existing.response;
    if (!existing.config.keyCipher) return fail(400, "Connect an AI key first.");
    const copy = await generateCopy({ config: existing.config, answers: answers.answers, env: input.env, fetchImpl });
    if (!copy.ok) return fail(502, copy.error);
    const planned = planShop(copy.raw, answers.answers);
    if (!planned.ok) return fail(422, "The draft did not pass the claim check. Try again or rephrase the shop.");
    const slug = existing.store.slug.startsWith("draft-") ? await nextSlug(planned.plan.store.name, input.repo, existing.store.id) : null;
    const placeholder = existing.store.domain.endsWith(".shop.local");
    let binding: { domain: string; aliases: string; bound: boolean } | null = null;
    if (placeholder) {
      const owner = storeForHost(await input.repo.stores(), input.host);
      binding = chooseDomain({
        host: input.host,
        owner,
        selfId: existing.store.id,
        slug: slug || existing.store.slug,
      });
      if (isProtectedHostDomain(binding.domain)) return fail(403, "Quick setup cannot change this store.");
    }
    if (isProtectedStore({ ...existing.store, ...(binding ? { domain: binding.domain, aliases: binding.aliases } : {}), ...(slug ? { slug } : {}) })) {
      return fail(403, "Quick setup cannot change this store.");
    }
    await input.repo.updateStore(existing.store.id, applyPlanPatch(existing.store, planned.plan, binding, slug));
    await input.repo.replaceDrafts(existing.store.id, planned.plan);
    await input.repo.saveTheme?.(existing.store.id, answers.answers.look);
    const config: QuickConfig = {
      ...existing.config,
      description: answers.answers.description,
      shopName: planned.plan.store.name,
      country: answers.answers.country,
      currency: answers.answers.currency,
      look: answers.answers.look,
      heroHeadline: planned.plan.presentation.heroHeadline,
      heroSub: planned.plan.presentation.heroSub,
      about: planned.plan.presentation.about,
      generatedAt: new Date().toISOString(),
      bound: binding ? binding.bound : existing.config.bound,
    };
    await input.repo.saveConfig(existing.store.id, config);
    const store = (await input.repo.stores()).find((item) => item.id === existing.store.id);
    if (!store) return fail(500, "The shop could not be saved.");
    const state = await stateFor(input.repo, store, config, input.host);
    return { status: 200, body: { ok: true, ...state }, storeId: store.id };
  }

  return fail(400, "Choose a Quick setup action.");
}

function isProtectedHostDomain(domain: string): boolean {
  return isProtectedStore({ slug: "unused", domain, aliases: "" });
}

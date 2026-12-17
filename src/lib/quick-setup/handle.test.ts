import { describe, expect, it } from "vitest";
import { brandFor } from "../brand";
import { assertStoreWritable, chooseDomain, isProtectedStore } from "./access";
import { decryptSecret } from "./crypto";
import { handleQuickSetup } from "./handle";
import { blankStore, memoryRepo } from "./memory";
import { mockAiEnabled } from "./mock";

const SECRET = "sk-or-v1-super-secret-api-key-xyz";
const env = {
  NODE_ENV: "test",
  QUICK_SETUP_AI_MOCK: "1",
  SECRET_ENCRYPTION_KEY: "test-secret-key",
} as NodeJS.ProcessEnv;

const live = blankStore({
  id: "whs",
  slug: "weekly-home-supply",
  name: "Weekly Home Supply",
  domain: "weeklyhomesupply.com",
  aliases: "www.weeklyhomesupply.com",
});

const softly = blankStore({
  id: "soft",
  slug: "softly-home",
  name: "Softly Home",
  domain: "shopsoftlyhome.com",
  aliases: "www.shopsoftlyhome.com",
  themeAccent: "#1b3a2c",
});

const kiln = blankStore({
  id: "kiln",
  slug: "kiln",
  name: "Kiln & Co.",
  domain: "localhost",
  aliases: "127.0.0.1",
});

function snapshotShop(repo: ReturnType<typeof memoryRepo>, id: string) {
  const snap = repo.snapshot();
  return {
    store: snap.stores.find((store) => store.id === id),
    products: snap.products[id] ?? [],
    config: snap.configs[id] ?? null,
  };
}

describe("quick setup access control", () => {
  it("refuses an anonymous request before it writes anything", async () => {
    const repo = memoryRepo([live]);
    const result = await handleQuickSetup({
      authed: false,
      method: "POST",
      body: { action: "save-key", provider: "openrouter", apiKey: SECRET },
      host: "weeklyhomesupply.com",
      storeId: null,
      env,
      repo,
    });
    expect(result.status).toBe(401);
    expect(JSON.stringify(result.body)).not.toContain(SECRET);
    expect(repo.snapshot().stores).toHaveLength(1);
    expect(repo.snapshot().configs).toEqual({});
  });

  it("does not rewrite the live shops or the demo", async () => {
    const repo = memoryRepo([live, softly, kiln]);
    const before = [live, softly, kiln].map((store) => snapshotShop(repo, store.id));
    for (const store of [live, softly, kiln]) {
      const result = await handleQuickSetup({
        authed: true,
        method: "POST",
        body: {
          action: "generate",
          description: "Handmade candles for small apartments.",
          name: "Wick Room",
          country: "US",
          currency: "USD",
          look: "grove",
        },
        host: store.domain,
        storeId: store.id,
        env,
        repo,
      });
      expect(result.status).toBe(403);
    }
    expect([live, softly, kiln].map((store) => snapshotShop(repo, store.id))).toEqual(before);
    expect(isProtectedStore({ slug: "weekly-home-supply", domain: "example.com" })).toBe(true);
    expect(isProtectedStore({ slug: "other", domain: "www.shopsoftlyhome.com" })).toBe(true);
    expect(chooseDomain({ host: "weeklyhomesupply.com", owner: live, selfId: null, slug: "wick-room" }).domain).not.toBe("weeklyhomesupply.com");
  });

  it("refuses a live shop even if its module row claims to be a quick setup", async () => {
    const repo = memoryRepo([live]);
    await repo.saveConfig("whs", {
      origin: "quick-setup",
      provider: "openrouter",
      model: "openai/gpt-4o-mini",
      keyCipher: "v1.aa.bb.cc",
      description: "Handmade candles for small apartments.",
      shopName: "Weekly Home Supply",
      country: "US",
      currency: "USD",
      look: "linen",
      heroHeadline: "",
      heroSub: "",
      about: "",
      generatedAt: "",
      bound: true,
    });
    const result = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: {
        action: "generate",
        description: "Handmade candles for small apartments.",
        name: "Replaced",
        country: "US",
        currency: "USD",
        look: "night",
      },
      host: "weeklyhomesupply.com",
      storeId: "whs",
      env,
      repo,
    });
    expect(result.status).toBe(403);
    expect(repo.snapshot().stores[0]?.name).toBe("Weekly Home Supply");
    expect(repo.snapshot().stores[0]?.themeAccent).toBe(live.themeAccent);
    expect(repo.snapshot().products.whs ?? []).toEqual([]);
  });

  it("stores a validated key encrypted and generates drafts on a new store", async () => {
    const repo = memoryRepo([live, softly, kiln]);
    const calls: string[] = [];
    const saved = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: { action: "save-key", provider: "openrouter", apiKey: SECRET, model: "openai/gpt-4o-mini" },
      host: "weeklyhomesupply.com",
      storeId: null,
      env,
      fetchImpl: async (url) => {
        calls.push(url);
        return new Response("{}", { status: 200 });
      },
      repo,
    });
    expect(saved.status).toBe(200);
    expect(saved.body.configured).toBe(true);
    expect(calls).toEqual([]);
    expect(JSON.stringify(saved.body)).not.toContain(SECRET);
    const cipher = repo.snapshot().configs[saved.storeId || ""]?.keyCipher || "";
    expect(cipher).not.toContain(SECRET);
    expect(decryptSecret(cipher, env)).toBe(SECRET);
    expect(snapshotShop(repo, "whs").store).toEqual(live);

    const generated = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: {
        action: "generate",
        description: "Handmade candles for small apartments.",
        name: "Wick Room",
        country: "DE",
        currency: "EUR",
        look: "linen",
      },
      host: "weeklyhomesupply.com",
      storeId: saved.storeId || null,
      env,
      repo,
    });
    expect(generated.status).toBe(200);
    expect(generated.body.previewHref).toMatch(/^\/shops\/.+setup=1/);
    expect(generated.body.bound).toBe(false);
    const drafts = repo.snapshot().products[generated.storeId || ""] || [];
    expect(drafts.length).toBeGreaterThanOrEqual(2);
    expect(drafts.every((product) => product.status === "draft" && product.priceCents === 0)).toBe(true);
    expect(snapshotShop(repo, "whs").store).toEqual(live);
    expect(snapshotShop(repo, "soft").store).toEqual(softly);
    expect(snapshotShop(repo, "kiln").store).toEqual(kiln);
    expect(repo.snapshot().stores.find((store) => store.id === generated.storeId)?.domain.endsWith(".shop.local")).toBe(true);

    const again = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: {
        action: "generate",
        description: "Handmade candles for small apartments.",
        name: "Wick Room",
        country: "DE",
        currency: "EUR",
        look: "grove",
      },
      host: "weeklyhomesupply.com",
      storeId: saved.storeId || null,
      env,
      repo,
    });
    expect(again.status).toBe(200);
    expect(repo.snapshot().products[generated.storeId || ""]?.length).toBe(drafts.length);
  });

  it("binds a free host and refuses to rewrite a shop that already has orders or outside products", async () => {
    const repo = memoryRepo([]);
    const saved = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: { action: "save-key", provider: "anthropic", apiKey: SECRET },
      host: "shop.example",
      storeId: null,
      env,
      repo,
    });
    const generated = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: {
        action: "generate",
        description: "Linen towels for a small kitchen.",
        country: "FR",
        currency: "EUR",
        look: "ink",
      },
      host: "shop.example",
      storeId: saved.storeId || null,
      env,
      repo,
    });
    expect(generated.status).toBe(200);
    expect(generated.body.previewHref).toBe("/?setup=1");
    expect(generated.body.bound).toBe(true);
    expect(repo.snapshot().stores.find((store) => store.id === generated.storeId)?.domain).toBe("shop.example");

    repo.setOrders(generated.storeId || "", 1);
    const blocked = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: {
        action: "generate",
        description: "Linen towels for a small kitchen.",
        country: "FR",
        currency: "EUR",
        look: "ink",
      },
      host: "shop.example",
      storeId: generated.storeId || null,
      env,
      repo,
    });
    expect(blocked.status).toBe(403);

    const fresh = memoryRepo([]);
    const key = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: { action: "save-key", provider: "openai", apiKey: SECRET },
      host: "other.example",
      storeId: null,
      env,
      repo: fresh,
    });
    fresh.addProduct(key.storeId || "", {
      status: "active",
      supplierConnector: null,
      slug: "real",
      title: "Real towel",
      priceCents: 2200,
      imageUrl: "/products/towels.png",
      collectionSlug: "home",
    });
    const refused = assertStoreWritable({
      authed: true,
      store: { slug: "draft-shop", domain: "other.example" },
      origin: "quick-setup",
      orderCount: 0,
      foreignProductCount: 1,
    });
    expect(refused.ok).toBe(false);
    const generatedOver = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: {
        action: "generate",
        description: "Linen towels for a small kitchen.",
        country: "FR",
        currency: "EUR",
        look: "ink",
      },
      host: "other.example",
      storeId: key.storeId || null,
      env,
      repo: fresh,
    });
    expect(generatedOver.status).toBe(403);
    expect(fresh.snapshot().products[key.storeId || ""]?.some((product) => product.slug === "real")).toBe(true);
  });

  it("does not store a key the provider rejects, even if the mock flag is set in production", async () => {
    const repo = memoryRepo([live]);
    const result = await handleQuickSetup({
      authed: true,
      method: "POST",
      body: { action: "save-key", provider: "openrouter", apiKey: SECRET },
      host: "weeklyhomesupply.com",
      storeId: "whs",
      env: { NODE_ENV: "production", QUICK_SETUP_AI_MOCK: "1", VERCEL: "1", SECRET_ENCRYPTION_KEY: "test-secret-key" } as NodeJS.ProcessEnv,
      fetchImpl: async () => new Response(JSON.stringify({ error: SECRET }), { status: 401 }),
      repo,
    });
    expect(result.status).toBe(400);
    expect(result.body.error).toMatch(/rejected/i);
    expect(JSON.stringify(result.body)).not.toContain(SECRET);
    expect(repo.snapshot().stores.map((store) => store.name)).toEqual(["Weekly Home Supply"]);
    expect(repo.snapshot().configs).toEqual({});
  });

  it("does not skip the provider check when the mock flag is set in production", () => {
    expect(mockAiEnabled({ NODE_ENV: "production", QUICK_SETUP_AI_MOCK: "1", VERCEL: "1" })).toBe(false);
    expect(mockAiEnabled(env)).toBe(true);
  });

  it("keeps the live storefront brand copy", () => {
    expect(brandFor({ slug: "weekly-home-supply" }).headline).toBe("Simple fixes for a cleaner, easier home.");
    expect(brandFor({ slug: "weekly-home-supply" }).sub).toContain("Shipped to US addresses");
    expect(brandFor({ slug: "softly-home" }).headline).toBe("Soft things for slower evenings.");
    expect(brandFor({ slug: "softly-home" }).sub).toContain("Delivered to US addresses");
    expect(brandFor({ slug: "kiln" }).headline).toBe("Shop the collection");
    expect(brandFor({ slug: "kiln" }).sub).toBe("");
  });
});

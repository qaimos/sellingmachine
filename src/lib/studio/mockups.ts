import type { PodSupplierId } from "./catalog";

export type MockupRequest = {
  supplier: PodSupplierId;
  blankId: string;
  designUrl: string;
  placement: "front" | "back";
  variantIds: string[];
};

export type MockupResult = { images: string[]; note?: string };

type Ctx = { env: Record<string, string | undefined>; fetchImpl?: typeof fetch };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function jsonFetch(ctx: Ctx, url: string, init: RequestInit): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await (ctx.fetchImpl ?? fetch)(url, init);
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

/** Printful Mockup Generator: create a task, then poll it until the mockups are ready. */
async function printfulMockup(req: MockupRequest, ctx: Ctx): Promise<MockupResult> {
  const token = ctx.env.PRINTFUL_API_TOKEN;
  if (!token) throw new Error("PRINTFUL_API_TOKEN is not set.");
  const base = (ctx.env.PRINTFUL_API_BASE_URL || "https://api.printful.com").replace(/\/$/, "");
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  if (ctx.env.PRINTFUL_STORE_ID) headers["x-pf-store-id"] = ctx.env.PRINTFUL_STORE_ID;
  const variantIds = req.variantIds.map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 20);
  const created = await jsonFetch(ctx, `${base}/mockup-generator/create-task/${encodeURIComponent(req.blankId)}`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...(variantIds.length ? { variant_ids: variantIds } : {}),
      format: "jpg",
      files: [{ placement: req.placement, image_url: req.designUrl, position: { area_width: 1800, area_height: 2400, width: 1800, height: 2400, top: 0, left: 0 } }],
    }),
  });
  const task = (created.data as { result?: { task_key?: string }; error?: { message?: string } } | null);
  if (!created.ok || !task?.result?.task_key) {
    throw new Error(`Printful mockup task failed: ${task?.error?.message || `HTTP ${created.status}`}`);
  }
  for (let attempt = 0; attempt < 10; attempt++) {
    await sleep(attempt === 0 ? 1500 : 2500);
    const polled = await jsonFetch(ctx, `${base}/mockup-generator/task?task_key=${encodeURIComponent(task.result.task_key)}`, { method: "GET", headers });
    const result = (polled.data as { result?: { status?: string; error?: string; mockups?: { mockup_url?: string; extra?: { url?: string }[] }[] } } | null)?.result;
    if (result?.status === "completed") {
      const images = (result.mockups ?? []).flatMap((m) => [m.mockup_url, ...(m.extra ?? []).map((e) => e.url)]).filter((u): u is string => Boolean(u));
      return { images: [...new Set(images)].slice(0, 12) };
    }
    if (result?.status === "failed") throw new Error(`Printful mockup failed: ${result.error || "unknown error"}`);
  }
  return { images: [], note: "Printful is still generating the mockup. Try again in a moment." };
}

/**
 * Printify renders mockups only for shop products, so this creates a temporary product,
 * reads its images, and deletes it again.
 */
async function printifyMockup(req: MockupRequest, ctx: Ctx): Promise<MockupResult> {
  const token = ctx.env.PRINTIFY_API_TOKEN;
  const shopId = ctx.env.PRINTIFY_SHOP_ID;
  if (!token) throw new Error("PRINTIFY_API_TOKEN is not set.");
  if (!shopId) throw new Error("PRINTIFY_SHOP_ID is required for Printify mockups.");
  const base = (ctx.env.PRINTIFY_API_BASE_URL || "https://api.printify.com/v1").replace(/\/$/, "");
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json", "user-agent": "SellingMachine/1.0" };
  const [blueprintRaw, providerRaw] = req.blankId.split(":");
  const blueprintId = Number(blueprintRaw);
  if (!Number.isInteger(blueprintId) || blueprintId <= 0) throw new Error("Invalid Printify blueprint id.");
  let providerId = Number(providerRaw);
  if (!Number.isInteger(providerId) || providerId <= 0) {
    const providers = await jsonFetch(ctx, `${base}/catalog/blueprints/${blueprintId}/print_providers.json`, { method: "GET", headers });
    providerId = Number((providers.data as { id: number }[] | null)?.[0]?.id);
    if (!providerId) throw new Error("Printify blueprint has no print provider.");
  }
  const variantIds = req.variantIds
    .map((vid) => Number(vid.split(":").pop()))
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, 10);
  if (!variantIds.length) throw new Error("Choose at least one colour and size before requesting a Printify mockup.");

  const upload = await jsonFetch(ctx, `${base}/uploads/images.json`, {
    method: "POST",
    headers,
    body: JSON.stringify({ file_name: "sellingmachine-design.png", url: req.designUrl }),
  });
  const imageId = (upload.data as { id?: string } | null)?.id;
  if (!upload.ok || !imageId) throw new Error(`Printify image upload failed: HTTP ${upload.status}`);

  const created = await jsonFetch(ctx, `${base}/shops/${encodeURIComponent(shopId)}/products.json`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: "SellingMachine studio mockup (temporary)",
      description: "Temporary product created by the SellingMachine T-shirt studio to render a mockup.",
      blueprint_id: blueprintId,
      print_provider_id: providerId,
      variants: variantIds.map((id) => ({ id, price: 2500, is_enabled: true })),
      print_areas: [
        {
          variant_ids: variantIds,
          placeholders: [{ position: req.placement, images: [{ id: imageId, x: 0.5, y: 0.5, scale: 1, angle: 0 }] }],
        },
      ],
    }),
  });
  const product = created.data as { id?: string; images?: { src?: string }[] } | null;
  if (!created.ok || !product?.id) throw new Error(`Printify mockup product failed: HTTP ${created.status}`);
  try {
    let images = (product.images ?? []).map((i) => i.src).filter((u): u is string => Boolean(u));
    for (let attempt = 0; attempt < 4 && !images.length; attempt++) {
      await sleep(2000);
      const read = await jsonFetch(ctx, `${base}/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(product.id)}.json`, { method: "GET", headers });
      images = ((read.data as { images?: { src?: string }[] } | null)?.images ?? []).map((i) => i.src).filter((u): u is string => Boolean(u));
    }
    return { images: [...new Set(images)].slice(0, 12) };
  } finally {
    await jsonFetch(ctx, `${base}/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(product.id)}.json`, { method: "DELETE", headers }).catch(() => null);
  }
}

export async function generateSupplierMockup(req: MockupRequest, ctx: Ctx): Promise<MockupResult> {
  if (req.supplier === "printful") return printfulMockup(req, ctx);
  if (req.supplier === "printify") return printifyMockup(req, ctx);
  return { images: [], note: "Gelato has no mockup endpoint in this integration. Use the live preview instead." };
}

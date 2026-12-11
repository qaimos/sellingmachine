import { screenCopy } from "../ai/screen";
import { decidePriceChange } from "../guardrails";
import { minimumPriceCents } from "../profit";
import { db } from "../db";
import { importSupplierProduct } from "../catalog/import";

export async function applySuggestion(storeId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  const suggestion = await db().suggestion.findFirst({ where: { id, storeId } });
  if (!suggestion) return { ok: false, error: "Suggestion not found." };
  if (suggestion.status !== "pending") return { ok: false, error: "That suggestion is already resolved." };
  const store = await db().store.findUnique({ where: { id: storeId } });
  if (!store) return { ok: false, error: "Store not found." };
  const payload = JSON.parse(suggestion.payloadJson || "{}") as Record<string, unknown>;
  try {
    if (suggestion.type === "price_change") {
      const variantId = String(payload.variantId || "");
      const variant = await db().variant.findUnique({ where: { id: variantId } });
      if (!variant) return { ok: false, error: "Variant not found." };
      const floor = minimumPriceCents({
        supplierLandedCostCents: variant.costCents,
        paymentFeeBps: store.paymentFeeBps,
        paymentFixedFeeCents: store.paymentFixedFeeCents,
        minProfitCents: store.minProfitCents,
        shippingFlatCents: store.shippingFlatCents,
        freeShippingThresholdCents: store.freeShippingThresholdCents,
      });
      const next = typeof payload.proposedPriceCents === "number" ? Math.max(payload.proposedPriceCents, floor) : floor;
      const decision = decidePriceChange({
        currentCents: variant.priceCents,
        nextCents: next,
        floorCents: floor,
        scope: "owner",
        neverPriceBelowCost: store.neverPriceBelowCost,
        requireApprovalForPrice: false,
      });
      if (decision === "reject") return { ok: false, error: "The proposed price is still below the floor." };
      if (decision === "apply") {
        await db().variant.update({ where: { id: variant.id }, data: { priceCents: next } });
        if (suggestion.productId) await db().product.updateMany({ where: { id: suggestion.productId, status: "hidden" }, data: { status: "active" } });
      }
    } else if (suggestion.type === "copy_ab") {
      const title = String(payload.title || "");
      const description = String(payload.description || "");
      const seoTitle = String(payload.seoTitle || title);
      const seoDescription = String(payload.seoDescription || description);
      const screened = screenCopy([title, description, seoTitle, seoDescription].join("\n"));
      if (!screened.ok) return { ok: false, error: `Copy still fails the guardrail: ${screened.violations.join(", ")}` };
      if (!suggestion.productId || !title) return { ok: false, error: "The copy suggestion has no product text." };
      await db().product.update({
        where: { id: suggestion.productId },
        data: { title, description, seoTitle, seoDescription },
      });
    } else if (suggestion.type === "retire") {
      if (suggestion.productId) await db().product.update({ where: { id: suggestion.productId }, data: { status: "retired" } });
    } else if (suggestion.type === "out_of_stock") {
      if (suggestion.productId) await db().product.update({ where: { id: suggestion.productId }, data: { status: "hidden" } });
    } else if (suggestion.type === "supplier_candidate") {
      await importSupplierProduct(storeId, String(payload.connector || "example"), String(payload.externalId || ""));
      if (payload.candidateId) {
        await db().supplierCandidate.update({ where: { id: String(payload.candidateId) }, data: { status: "imported" } }).catch(() => undefined);
      }
    } else if (suggestion.type === "ad_spend") {
      // Approval records the decision. v1 does not call an ads API.
    } else if (suggestion.type === "discount") {
      return { ok: false, error: "Discounts are not created automatically." };
    } else {
      return { ok: false, error: `Unknown suggestion type ${suggestion.type}.` };
    }
    await db().suggestion.update({ where: { id }, data: { status: "approved", resolvedAt: new Date() } });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not apply the suggestion." };
  }
}

export async function rejectSuggestion(storeId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  const suggestion = await db().suggestion.findFirst({ where: { id, storeId, status: "pending" } });
  if (!suggestion) return { ok: false, error: "Suggestion not found." };
  await db().suggestion.update({ where: { id }, data: { status: "rejected", resolvedAt: new Date() } });
  return { ok: true };
}

import { slugify, stripHtml } from "../money";
import { minimumPriceCents } from "../profit";
import { supplierEnvForStore } from "../suppliers/context";
import { getConnector } from "../suppliers/registry";
import { db } from "../db";
import { shipTo } from "../store/current";

export async function importSupplierProduct(storeId: string, connectorId: string, externalId: string) {
  const store = await db().store.findUnique({ where: { id: storeId } });
  if (!store) throw new Error("Store not found.");
  const env = await supplierEnvForStore(storeId, connectorId);
  const imported = await getConnector(connectorId).importProduct(externalId, {
    env,
    shipToCountry: shipTo(store)[0] || "US",
  });
  const base = slugify(imported.title);
  let slug = base;
  let n = 2;
  while (await db().product.findUnique({ where: { storeId_slug: { storeId, slug } } })) {
    slug = `${base}-${n}`;
    n += 1;
  }
  const description = stripHtml(imported.description) || imported.title;
  return db().product.create({
    data: {
      storeId,
      slug,
      title: imported.title,
      description,
      seoTitle: imported.title.slice(0, 60),
      seoDescription: description.slice(0, 155),
      brand: imported.brand || store.name,
      status: "active",
      supplierConnector: connectorId,
      supplierProductId: imported.externalId,
      warehouse: imported.warehouse,
      shippingEstimateCents: imported.shippingEstimateCents ?? 0,
      gtin: imported.variants.find((variant) => variant.barcode)?.barcode,
      images: {
        create: (imported.images.length ? imported.images : [{ url: "/products/mug.png", alt: imported.title }]).map((image, index) => ({
          url: image.url,
          alt: image.alt,
          position: index,
        })),
      },
      variants: {
        create: imported.variants.map((variant) => {
          const priceCents = minimumPriceCents({
            supplierLandedCostCents: variant.landedCostCents,
            paymentFeeBps: store.paymentFeeBps,
            paymentFixedFeeCents: store.paymentFixedFeeCents,
            minProfitCents: store.minProfitCents,
            shippingFlatCents: store.shippingFlatCents,
            freeShippingThresholdCents: store.freeShippingThresholdCents,
          });
          return {
            sku: variant.sku.slice(0, 60),
            title: variant.title,
            optionsJson: JSON.stringify(variant.options),
            priceCents,
            costCents: variant.landedCostCents,
            stock: variant.stock,
            weightGrams: variant.weightGrams,
            supplierVid: variant.externalVariantId,
            imageUrl: variant.imageUrl,
            barcode: variant.barcode,
          };
        }),
      },
      metric: { create: {} },
    },
  });
}

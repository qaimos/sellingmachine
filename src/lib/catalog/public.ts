import type { FeedVariant } from "../feed/google";
import { formatMoney } from "../money";
import { customerShippingCents } from "../profit";
import { db } from "../db";
import { isVisible, shipTo, type StoreProduct } from "../store/current";
import type { Store } from "@prisma/client";

type WithVariants = NonNullable<StoreProduct>;

export function toPublicProduct(store: Store, product: WithVariants, origin: string) {
  const variants = product.variants.filter((variant) => (store.autoHideOutOfStock ? variant.stock > 0 : true));
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    description: product.description,
    url: `${origin}/products/${product.slug}`,
    brand: product.brand,
    images: product.images.map((image) => ({ url: absolute(origin, image.url), alt: image.alt })),
    variants: variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      title: variant.title,
      price: { amount: (variant.priceCents / 100).toFixed(2), currency: store.currency },
      available: variant.stock > 0,
      stock: variant.stock,
    })),
    shipping: {
      currency: store.currency,
      countries: shipTo(store),
      flatRate: formatMoney(store.shippingFlatCents, store.currency),
      freeOver: store.freeShippingThresholdCents ? formatMoney(store.freeShippingThresholdCents, store.currency) : null,
    },
  };
}

export async function feedVariants(store: Store): Promise<FeedVariant[]> {
  const products = await db().product.findMany({
    where: { storeId: store.id },
    include: { variants: true, images: { orderBy: { position: "asc" } } },
  });
  return products.filter((product) => isVisible(store, product)).flatMap((product) =>
    product.variants
      .filter((variant) => (store.autoHideOutOfStock ? variant.stock > 0 : true))
      .map((variant) => ({
        sku: variant.sku,
        title: variant.title,
        productTitle: product.title,
        description: product.description,
        slug: product.slug,
        imageUrl: variant.imageUrl || product.images[0]?.url || "/products/mug.png",
        priceCents: variant.priceCents,
        stock: variant.stock,
        brand: product.brand,
        gtin: variant.barcode || product.gtin,
        mpn: variant.sku,
        condition: product.condition,
        itemGroupId: product.id,
        status: product.status,
      })),
  );
}

export function shippingQuote(store: Store, priceCents: number) {
  return customerShippingCents(priceCents, store.shippingFlatCents, store.freeShippingThresholdCents);
}

export function agentHeaders(response: Response): Response {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return response;
}

function absolute(origin: string, url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${origin}${url.startsWith("/") ? url : `/${url}`}`;
}

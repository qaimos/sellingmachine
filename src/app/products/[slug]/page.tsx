import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Beacon } from "@/components/beacon";
import { Chrome } from "@/components/chrome";
import { addToCart } from "@/lib/storefront/actions";
import { formatMoney } from "@/lib/money";
import { customerShippingCents } from "@/lib/profit";
import { conversionConfigSchema } from "@/lib/modules/conversion/config";
import { conversionIsActive, productConversionCopy, type PricingFees } from "@/lib/modules/conversion/pricing";
import { getModuleSnapshot } from "@/lib/modules/state";
import { getCurrentStore, visibleProduct } from "@/lib/store/current";
import { headers } from "next/headers";
import { requestOrigin } from "@/lib/host";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getCurrentStore();
  const product = store ? await visibleProduct(store.id, slug) : null;
  if (!product || !store) return { title: "Product" };
  return {
    title: product.seoTitle,
    description: product.seoDescription,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.seoTitle,
      description: product.seoDescription,
      type: "website",
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getCurrentStore();
  if (!store) notFound();
  const [product, conversion] = await Promise.all([
    visibleProduct(store.id, slug),
    getModuleSnapshot(store.id, "conversion").catch(() => null),
  ]);
  if (!product) notFound();
  const fees: PricingFees = {
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
    neverPriceBelowCost: store.neverPriceBelowCost,
  };
  const conversionConfig = conversionConfigSchema.parse(conversion?.config ?? {});
  const conversionOffers = productConversionCopy({
    active: conversionIsActive(Boolean(conversion?.enabled), conversionConfig, store.blockAutomaticDiscounts),
    config: conversionConfig,
    variants: product.variants.filter((variant) => variant.stock > 0).map((variant) => ({
      id: variant.id,
      title: variant.title,
      priceCents: variant.priceCents,
      costCents: variant.costCents,
    })),
    fees,
  });
  const origin = requestOrigin(await headers());
  const offers = product.variants
    .filter((variant) => (store.autoHideOutOfStock ? variant.stock > 0 : true))
    .map((variant) => ({
      "@type": "Offer",
      sku: variant.sku,
      priceCurrency: store.currency,
      price: (variant.priceCents / 100).toFixed(2),
      availability: variant.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url: `${origin}/products/${product.slug}`,
    }));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.seoDescription,
    image: product.images.map((image) => new URL(image.url, origin).toString()),
    brand: { "@type": "Brand", name: product.brand },
    offers,
  };
  return (
    <Chrome store={store}>
      <Beacon path={`/products/${product.slug}`} productId={product.id} />
      <article className="wrap product">
        <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || product.title} width={900} height={900} />
        <div>
          <p className="kicker">{product.brand}</p>
          <h1>{product.title}</h1>
          <p>{product.description}</p>
          <form action={addToCart}>
            {product.variants.filter((variant) => variant.stock > 0).map((variant, index) => {
              const shipping = customerShippingCents(variant.priceCents, store.shippingFlatCents, store.freeShippingThresholdCents);
              return (
                <label className="option" key={variant.id}>
                  <span>
                    <input type="radio" name="variantId" value={variant.id} defaultChecked={index === 0} /> {variant.title}
                    <span className="kicker"> · {variant.stock} in stock · shipping {formatMoney(shipping, store.currency)}</span>
                  </span>
                  <span className="price">{formatMoney(variant.priceCents, store.currency)}</span>
                </label>
              );
            })}
            <button className="btn" type="submit">Add to cart</button>
          </form>
          {conversionOffers.breaks.length ? (
            <ul>
              {conversionOffers.breaks.map((offer) => (
                <li key={`${offer.variantId}-${offer.minQuantity}`}>
                  {offer.variantTitle}: buy {offer.minQuantity}, save {offer.percentOff}% ({formatMoney(offer.unitPriceCents, store.currency)} each)
                </li>
              ))}
            </ul>
          ) : null}
          {conversionOffers.bundles.length ? (
            <ul>
              {conversionOffers.bundles.map((offer) => (
                <li key={offer.id}>{offer.title}: save {offer.percentOff}% when every item in the bundle is in the cart.</li>
              ))}
            </ul>
          ) : null}
        </div>
      </article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </Chrome>
  );
}

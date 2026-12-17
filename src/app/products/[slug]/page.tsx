import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Beacon } from "@/components/beacon";
import { BuyBox } from "@/components/buy-box";
import { Chrome } from "@/components/chrome";
import { Gallery } from "@/components/gallery";
import { ProductCard } from "@/components/product-card";
import { brandFor, descriptionBlocks } from "@/lib/brand";
import { requestOrigin } from "@/lib/host";
import { formatMoney } from "@/lib/money";
import { conversionConfigSchema } from "@/lib/modules/conversion/config";
import { conversionIsActive, productConversionCopy, type PricingFees } from "@/lib/modules/conversion/pricing";
import { getModuleSnapshot } from "@/lib/modules/state";
import { addToCart } from "@/lib/storefront/actions";
import { DraftProduct } from "@/components/draft-product";
import { findQuickDraft, readQuickSetupPresentation } from "@/lib/quick-setup/present";
import { getCurrentStore, visibleProduct, visibleProducts } from "@/lib/store/current";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getCurrentStore();
  const product = store ? await visibleProduct(store.id, slug) : null;
  if (!product || !store) {
    const draft = store ? await findQuickDraft(store.id, slug) : null;
    if (draft) return { title: `Draft · ${draft.title}`, robots: { index: false, follow: false } };
    return { title: "Product" };
  }
  return {
    title: product.seoTitle,
    description: product.seoDescription,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.seoTitle,
      description: product.seoDescription,
      type: "website",
      siteName: store.name,
      images: product.images[0] ? [{ url: product.images[0].url, alt: product.images[0].alt }] : undefined,
    },
    twitter: { card: "summary_large_image", title: product.seoTitle, description: product.seoDescription },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getCurrentStore();
  if (!store) notFound();
  const product = await visibleProduct(store.id, slug);
  if (!product) {
    const draft = await findQuickDraft(store.id, slug);
    if (draft) {
      const presentation = await readQuickSetupPresentation(store.id);
      return <DraftProduct store={store} product={draft} basePath="" countryName={presentation?.countryName || "your country"} />;
    }
    notFound();
  }
  const brand = brandFor(store);
  const conversion = await getModuleSnapshot(store.id, "conversion").catch(() => null);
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
  const live = product.variants.filter((variant) => (store.autoHideOutOfStock ? variant.stock > 0 : true));
  const siblings = (await visibleProducts(store.id))
    .filter((other) => other.id !== product.id && other.collections.some((link) => product.collections.some((own) => own.collectionId === link.collectionId)))
    .slice(0, 4);
  const collection = product.collections[0]?.collection;
  const url = `${origin}/products/${product.slug}`;
  const offers = live.map((variant) => ({
    "@type": "Offer",
    sku: variant.sku,
    name: variant.title,
    priceCurrency: store.currency,
    price: (variant.priceCents / 100).toFixed(2),
    itemCondition: "https://schema.org/NewCondition",
    availability: variant.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    url,
    seller: { "@type": "Organization", name: store.name },
    shippingDetails: {
      "@type": "OfferShippingDetails",
      shippingRate: { "@type": "MonetaryAmount", value: ((variant.priceCents >= (store.freeShippingThresholdCents ?? Infinity) ? 0 : store.shippingFlatCents) / 100).toFixed(2), currency: store.currency },
      shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
    },
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "US",
      returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
    },
  }));
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.title,
      description: product.seoDescription,
      sku: live[0]?.sku,
      image: product.images.map((image) => new URL(image.url, origin).toString()),
      brand: { "@type": "Brand", name: product.brand },
      offers,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: origin },
        ...(collection ? [{ "@type": "ListItem", position: 2, name: collection.title, item: `${origin}/collections/${collection.slug}` }] : []),
        { "@type": "ListItem", position: collection ? 3 : 2, name: product.title, item: url },
      ],
    },
  ];
  const blocks = descriptionBlocks(product.description);
  return (
    <Chrome store={store}>
      <Beacon path={`/products/${product.slug}`} productId={product.id} />
      <div className="wrap">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link> / {collection ? <><Link href={`/collections/${collection.slug}`}>{collection.title}</Link> / </> : null}<span>{product.title}</span>
        </nav>
        <article className="product">
          <Gallery images={product.images.map((image) => ({ url: image.url, alt: image.alt }))} title={product.title} />
          <div className="product-info">
            <p className="kicker">{product.brand}</p>
            <h1>{product.title}</h1>
            <BuyBox
              variants={live.map((variant) => ({ id: variant.id, title: variant.title, priceCents: variant.priceCents, stock: variant.stock, imageUrl: variant.imageUrl }))}
              currency={store.currency}
              action={addToCart}
              shippingFlatCents={store.shippingFlatCents}
              freeThresholdCents={store.freeShippingThresholdCents}
            />
            {conversionOffers.breaks.length ? (
              <ul>
                {conversionOffers.breaks.map((offer) => (
                  <li key={offer.variantId + "-" + offer.minQuantity}>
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
            <ul className="assure">
              {brand.trust.map((item) => (
                <li key={item.title}><strong>{item.title}.</strong> {item.text}</li>
              ))}
            </ul>
            <div className="desc">
              <h2>Details</h2>
              {blocks.map((block, index) =>
                block.type === "p" ? <p key={index}>{block.text}</p> : (
                  <ul key={index}>{block.items.map((item) => <li key={item}>{item}</li>)}</ul>
                ),
              )}
            </div>
          </div>
        </article>
        {siblings.length ? (
          <section className="section" aria-labelledby="more">
            <h2 id="more">More from {collection?.title ?? store.name}</h2>
            <div className="grid">
              {siblings.map((other) => (
                <ProductCard key={other.id} product={other} currency={store.currency} freeThresholdCents={store.freeShippingThresholdCents} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </Chrome>
  );
}

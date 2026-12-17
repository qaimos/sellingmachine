import Link from "next/link";
import { formatMoney } from "@/lib/money";

type CardProduct = {
  slug: string;
  title: string;
  images: { url: string; alt: string }[];
  variants: { priceCents: number; stock: number }[];
};

export function ProductCard({
  product,
  currency,
  freeThresholdCents,
  href,
  draft = false,
}: {
  product: CardProduct;
  currency: string;
  freeThresholdCents: number | null;
  href?: string;
  draft?: boolean;
}) {
  const to = href ?? `/products/${product.slug}`;
  if (draft) {
    return (
      <Link className="card" href={to}>
        <span className="card-img">
          <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || product.title} width={600} height={600} loading="lazy" />
        </span>
        <span className="card-body">
          <h3>{product.title}</h3>
          <span className="card-meta">
            <span className="tag">Draft</span>
            <span className="price">Price not set</span>
          </span>
        </span>
      </Link>
    );
  }
  const live = product.variants.filter((variant) => variant.stock > 0);
  const prices = live.map((variant) => variant.priceCents);
  const low = Math.min(...prices);
  const varies = Math.max(...prices) !== low;
  const free = freeThresholdCents != null && low >= freeThresholdCents;
  return (
    <Link className="card" href={to}>
      <span className="card-img">
        <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || product.title} width={600} height={600} loading="lazy" />
      </span>
      <span className="card-body">
        <h3>{product.title}</h3>
        <span className="card-meta">
          <span className="price">{varies ? "From " : ""}{formatMoney(low, currency)}</span>
          {free ? <span className="tag">Free shipping</span> : null}
        </span>
      </span>
    </Link>
  );
}

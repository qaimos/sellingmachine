import type { Store } from "@prisma/client";
import Link from "next/link";
import { Chrome } from "@/components/chrome";
import { descriptionBlocks } from "@/lib/brand";

type DraftProduct = {
  id: string;
  title: string;
  description: string;
  brand: string;
  images: { url: string; alt: string }[];
};

export function DraftProduct({
  store,
  product,
  basePath,
  countryName,
}: {
  store: Store;
  product: DraftProduct;
  basePath: string;
  countryName: string;
}) {
  const blocks = descriptionBlocks(product.description);
  const home = basePath || "/";
  return (
    <div
      className="quick-shop"
      style={{
        ["--paper" as string]: store.themeBackground,
        ["--ink" as string]: store.themeInk,
        ["--accent" as string]: store.themeAccent,
        background: "var(--paper)",
        color: "var(--ink)",
        minHeight: "100vh",
      }}
    >
      <Chrome
        store={store}
        prefix={basePath}
        announce="Draft sample · Not for sale · Price not set"
        footerNote={`Ships to ${countryName} once you confirm it.`}
      >
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href={home}>Home</Link> / <span>{product.title}</span>
          </nav>
          <article className="product">
            <div className="gallery">
              <div className="gallery-main">
                <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || product.title} width={800} height={800} />
              </div>
            </div>
            <div className="product-info">
              <p className="kicker">Draft · {product.brand}</p>
              <h1>{product.title}</h1>
              <div className="buybox">
                <p className="buy-price"><span>Price not set</span></p>
                <p>This sample is not for sale. It is hidden from checkout and from the product feed. Set a price in the admin, then switch the status to active when you want it in the shop.</p>
                <div className="cta-row">
                  <Link className="btn primary" href={`/admin/products/${product.id}`}>Edit this draft</Link>
                </div>
              </div>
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
        </div>
      </Chrome>
    </div>
  );
}

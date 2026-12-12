import { escapeXml, feedTitle, shippingPriceCents, visibleFeedItems, type FeedStore, type FeedVariant } from "../../feed/google";
import { clip, formatFeedPrice } from "../../money";

function absolute(origin: string, url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${origin.replace(/\/$/, "")}${url.startsWith("/") ? url : `/${url}`}`;
}

function availability(stock: number, style: "google" | "catalog"): string {
  const inStock = stock > 0;
  if (style === "google") return inStock ? "in_stock" : "out_of_stock";
  return inStock ? "in stock" : "out of stock";
}

export function buildPinterestFeedXml(store: FeedStore, items: FeedVariant[], origin: string, autoHideOutOfStock = true): string {
  const visible = visibleFeedItems(items, autoHideOutOfStock);
  const body = visible.map((item) => pinterestItem(store, item, origin)).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(store.name)}</title>
    <link>${escapeXml(origin)}</link>
    <description>${escapeXml(`${store.name} Pinterest catalog`)}</description>
${body}
  </channel>
</rss>
`;
}

function pinterestItem(store: FeedStore, item: FeedVariant, origin: string): string {
  const link = `${origin.replace(/\/$/, "")}/products/${item.slug}`;
  return `    <item>
      <g:id>${escapeXml(item.sku)}</g:id>
      <title>${escapeXml(feedTitle(item))}</title>
      <description>${escapeXml(clip(item.description, 5000))}</description>
      <link>${escapeXml(link)}</link>
      <g:image_link>${escapeXml(absolute(origin, item.imageUrl))}</g:image_link>
      <g:price>${formatFeedPrice(item.priceCents, store.currency)}</g:price>
      <g:availability>${availability(item.stock, "google")}</g:availability>
      <g:condition>${escapeXml(item.condition || "new")}</g:condition>
      <g:brand>${escapeXml(item.brand)}</g:brand>
      <g:shipping>
        <g:country>${escapeXml(store.shipTo[0] || "US")}</g:country>
        <g:price>${formatFeedPrice(shippingPriceCents(item.priceCents, store), store.currency)}</g:price>
      </g:shipping>
    </item>`;
}

const META_HEADER = ["id", "title", "description", "availability", "condition", "price", "link", "image_link", "brand", "google_product_category"];
const TIKTOK_HEADER = ["sku_id", "title", "description", "availability", "condition", "price", "link", "image_link", "brand", "google_product_category"];

export function buildMetaCatalogCsv(store: FeedStore, items: FeedVariant[], origin: string, autoHideOutOfStock = true): string {
  return csv(META_HEADER, visibleFeedItems(items, autoHideOutOfStock).map((item) => catalogCells(store, item, origin, item.sku)));
}

export function buildTikTokCatalogCsv(store: FeedStore, items: FeedVariant[], origin: string, autoHideOutOfStock = true): string {
  return csv(TIKTOK_HEADER, visibleFeedItems(items, autoHideOutOfStock).map((item) => catalogCells(store, item, origin, item.sku)));
}

function catalogCells(store: FeedStore, item: FeedVariant, origin: string, id: string): string[] {
  return [
    id,
    feedTitle(item),
    clip(item.description, 5000),
    availability(item.stock, "catalog"),
    item.condition || "new",
    formatFeedPrice(item.priceCents, store.currency),
    `${origin.replace(/\/$/, "")}/products/${item.slug}`,
    absolute(origin, item.imageUrl),
    item.brand,
    "",
  ];
}

function csv(header: string[], rows: string[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n") + "\n";
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

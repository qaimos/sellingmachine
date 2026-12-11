import { clip, formatFeedPrice } from "../money";

export type FeedVariant = {
  sku: string;
  title: string;
  productTitle: string;
  description: string;
  slug: string;
  imageUrl: string;
  additionalImages?: string[];
  priceCents: number;
  stock: number;
  brand: string;
  gtin?: string | null;
  mpn?: string | null;
  condition?: string;
  itemGroupId: string;
  status: string;
};

export type FeedStore = {
  name: string;
  currency: string;
  shipTo: string[];
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
};

export function visibleFeedItems(items: FeedVariant[], autoHideOutOfStock: boolean): FeedVariant[] {
  return items.filter((item) => {
    if (item.status !== "active") return false;
    if (autoHideOutOfStock && item.stock <= 0) return false;
    return item.priceCents > 0 && item.brand.trim().length > 0 && item.imageUrl.trim().length > 0;
  });
}

export function shippingPriceCents(priceCents: number, store: FeedStore): number {
  if (store.freeShippingThresholdCents != null && priceCents >= store.freeShippingThresholdCents) return 0;
  return store.shippingFlatCents;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function absolute(origin: string, url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${origin.replace(/\/$/, "")}${url.startsWith("/") ? url : `/${url}`}`;
}

export function feedTitle(item: FeedVariant): string {
  if (!item.title || item.title === item.productTitle) return clip(item.productTitle, 150);
  return clip(`${item.productTitle} - ${item.title}`, 150);
}

function digits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

function identifierXml(item: FeedVariant): string {
  const gtin = digits(item.gtin);
  if (gtin.length >= 8 && gtin.length <= 14) return `<g:gtin>${gtin}</g:gtin>`;
  if (item.mpn?.trim()) return `<g:mpn>${escapeXml(item.mpn.trim())}</g:mpn>`;
  return "<g:identifier_exists>false</g:identifier_exists>";
}

export function buildGoogleFeedXml(
  store: FeedStore,
  items: FeedVariant[],
  origin: string,
  autoHideOutOfStock = true,
): string {
  const visible = visibleFeedItems(items, autoHideOutOfStock);
  const body = visible.map((item) => itemXml(store, item, origin)).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(store.name)}</title>
    <link>${escapeXml(origin)}</link>
    <description>${escapeXml(`${store.name} product feed`)}</description>
${body}
  </channel>
</rss>
`;
}

function itemXml(store: FeedStore, item: FeedVariant, origin: string): string {
  const ship = shippingPriceCents(item.priceCents, store);
  const shipping = store.shipTo
    .map(
      (country) => `      <g:shipping>
        <g:country>${escapeXml(country)}</g:country>
        <g:service>Standard</g:service>
        <g:price>${formatFeedPrice(ship, store.currency)}</g:price>
      </g:shipping>`,
    )
    .join("\n");
  const extra = (item.additionalImages ?? [])
    .slice(0, 10)
    .map((image) => `      <g:additional_image_link>${escapeXml(absolute(origin, image))}</g:additional_image_link>`)
    .join("\n");
  return `    <item>
      <g:id>${escapeXml(item.sku)}</g:id>
      <g:title>${escapeXml(feedTitle(item))}</g:title>
      <g:description>${escapeXml(clip(item.description, 5000))}</g:description>
      <g:link>${escapeXml(`${origin.replace(/\/$/, "")}/products/${item.slug}`)}</g:link>
      <g:image_link>${escapeXml(absolute(origin, item.imageUrl))}</g:image_link>
${extra}
      <g:availability>${item.stock > 0 ? "in_stock" : "out_of_stock"}</g:availability>
      <g:price>${formatFeedPrice(item.priceCents, store.currency)}</g:price>
      <g:brand>${escapeXml(item.brand)}</g:brand>
      <g:condition>${escapeXml(item.condition || "new")}</g:condition>
      <g:item_group_id>${escapeXml(item.itemGroupId)}</g:item_group_id>
      ${identifierXml(item)}
${shipping}
    </item>`;
}

export function buildGoogleFeedTsv(
  store: FeedStore,
  items: FeedVariant[],
  origin: string,
  autoHideOutOfStock = true,
): string {
  const header = [
    "id",
    "title",
    "description",
    "link",
    "image_link",
    "availability",
    "price",
    "brand",
    "condition",
    "gtin",
    "mpn",
    "identifier_exists",
    "shipping",
    "item_group_id",
  ];
  const rows = visibleFeedItems(items, autoHideOutOfStock).map((item) => {
    const gtin = digits(item.gtin);
    const hasGtin = gtin.length >= 8 && gtin.length <= 14;
    const ship = shippingPriceCents(item.priceCents, store);
    const shipping = store.shipTo
      .map((country) => `${country}::Standard:${formatFeedPrice(ship, store.currency)}`)
      .join(",");
    return [
      item.sku,
      feedTitle(item),
      clip(item.description, 5000),
      `${origin.replace(/\/$/, "")}/products/${item.slug}`,
      absolute(origin, item.imageUrl),
      item.stock > 0 ? "in_stock" : "out_of_stock",
      formatFeedPrice(item.priceCents, store.currency),
      item.brand,
      item.condition || "new",
      hasGtin ? gtin : "",
      item.mpn?.trim() || "",
      hasGtin || item.mpn?.trim() ? "" : "false",
      shipping,
      item.itemGroupId,
    ]
      .map(tsvCell)
      .join("\t");
  });
  return [header.join("\t"), ...rows].join("\n") + "\n";
}

function tsvCell(value: string): string {
  return value.replace(/\t/g, " ").replace(/\r?\n/g, " ");
}

export type ContentApiProduct = {
  offerId: string;
  title: string;
  description: string;
  link: string;
  imageLink: string;
  contentLanguage: "en";
  targetCountry: string;
  channel: "online";
  availability: "in_stock" | "out_of_stock";
  price: { value: string; currency: string };
  brand: string;
  condition: string;
  identifierExists: boolean;
  gtin?: string;
  mpn?: string;
  itemGroupId: string;
  shipping: { country: string; service: string; price: { value: string; currency: string } }[];
};

export function toContentApiProduct(item: FeedVariant, store: FeedStore, origin: string): ContentApiProduct {
  const gtin = digits(item.gtin);
  const hasGtin = gtin.length >= 8 && gtin.length <= 14;
  const mpn = item.mpn?.trim() || undefined;
  const ship = shippingPriceCents(item.priceCents, store);
  return {
    offerId: item.sku,
    title: feedTitle(item),
    description: clip(item.description, 5000),
    link: `${origin.replace(/\/$/, "")}/products/${item.slug}`,
    imageLink: absolute(origin, item.imageUrl),
    contentLanguage: "en",
    targetCountry: store.shipTo[0] || "US",
    channel: "online",
    availability: item.stock > 0 ? "in_stock" : "out_of_stock",
    price: { value: (item.priceCents / 100).toFixed(2), currency: store.currency },
    brand: item.brand,
    condition: item.condition || "new",
    identifierExists: hasGtin || Boolean(mpn),
    ...(hasGtin ? { gtin } : {}),
    ...(mpn ? { mpn } : {}),
    itemGroupId: item.itemGroupId,
    shipping: store.shipTo.map((country) => ({
      country,
      service: "Standard",
      price: { value: (ship / 100).toFixed(2), currency: store.currency },
    })),
  };
}

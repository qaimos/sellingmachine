import type { PrismaClient } from "@prisma/client";
import { hashApiKey } from "../auth";
import { db } from "../db";

const policies = {
  policyShipping:
    "Sample policy for the demo store. Replace it before you sell. Orders ship to the United States, Canada, and the United Kingdom. A flat rate is charged until the free-shipping threshold, then shipping is free. Delivery times depend on the supplier.",
  policyReturns:
    "Sample policy for the demo store. Replace it before you sell. You can request a return within 30 days of delivery if the item is unused. Write to the store email on your receipt and include the order number.",
  policyPrivacy:
    "Sample policy for the demo store. Replace it before you sell. The store keeps your email, shipping address, and the pages you view so it can fulfill the order and understand which products sell. It does not sell that information.",
  policyTerms:
    "Sample policy for the demo store. Replace it before you sell. Prices are in US dollars. Payment is collected by Stripe. The store owner is responsible for the accuracy of product descriptions.",
};

type SeedVariant = {
  sku: string;
  title: string;
  priceCents: number;
  costCents: number;
  stock: number;
  barcode?: string;
};

type SeedProduct = {
  slug: string;
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  brand: string;
  image: string;
  alt: string;
  collection: string;
  gtin?: string;
  variants: SeedVariant[];
  views: number;
  addToCarts: number;
  checkouts: number;
  sales: number;
  status?: string;
};

const products: SeedProduct[] = [
  {
    slug: "stoneware-dripper",
    title: "Stoneware pour-over dripper",
    description: "Matte stoneware sized for a 02 paper filter. It sits on a mug or a carafe.",
    seoTitle: "Stoneware pour-over dripper",
    seoDescription: "Matte stoneware dripper sized for a 02 filter. Natural or speckled glaze.",
    brand: "Kiln & Co.",
    image: "/products/dripper.png",
    alt: "Stoneware pour-over dripper",
    collection: "kitchen",
    views: 80,
    addToCarts: 14,
    checkouts: 6,
    sales: 4,
    variants: [
      { sku: "DRIP-NAT", title: "Natural", priceCents: 3200, costCents: 1100, stock: 12 },
      { sku: "DRIP-SPECK", title: "Speckled", priceCents: 3400, costCents: 1150, stock: 6 },
    ],
  },
  {
    slug: "linen-tea-towels",
    title: "Linen tea towels",
    description: "A pair of washed linen towels, 50 by 70 centimetres, with a hemmed edge.",
    seoTitle: "Washed linen tea towels, set of two",
    seoDescription: "Two washed linen tea towels, 50 by 70 centimetres, in oat.",
    brand: "Kiln & Co.",
    image: "/products/towels.png",
    alt: "Folded linen tea towels",
    collection: "kitchen",
    gtin: "5901234123457",
    views: 36,
    addToCarts: 8,
    checkouts: 3,
    sales: 2,
    variants: [{ sku: "TOWEL-OAT", title: "Oat, set of two", priceCents: 2800, costCents: 900, stock: 20, barcode: "5901234123457" }],
  },
  {
    slug: "oak-desk-lamp",
    title: "Oak desk lamp",
    description: "A small oak arm and a linen shade. It uses an E26 bulb, which is not included.",
    seoTitle: "Oak desk lamp with linen shade",
    seoDescription: "Small oak desk lamp with a linen shade. Brass or black fitting. Bulb not included.",
    brand: "Kiln & Co.",
    image: "/products/lamp.png",
    alt: "Oak desk lamp",
    collection: "home",
    views: 54,
    addToCarts: 7,
    checkouts: 3,
    sales: 2,
    variants: [
      { sku: "LAMP-BRASS", title: "Brass", priceCents: 8900, costCents: 3400, stock: 4 },
      { sku: "LAMP-BLACK", title: "Black", priceCents: 8900, costCents: 3400, stock: 0 },
    ],
  },
  {
    slug: "travel-bottle",
    title: "Insulated travel bottle",
    description: "Double-wall stainless bottle with a screw cap. It holds water, not a medical claim.",
    seoTitle: "Insulated stainless travel bottle",
    seoDescription: "Double-wall stainless bottle in 500 ml or 750 ml, with a screw cap.",
    brand: "Kiln & Co.",
    image: "/products/bottle.png",
    alt: "Stainless travel bottle",
    collection: "travel",
    views: 44,
    addToCarts: 9,
    checkouts: 4,
    sales: 2,
    variants: [
      { sku: "BOTTLE-500", title: "500 ml", priceCents: 2600, costCents: 800, stock: 15 },
      { sku: "BOTTLE-750", title: "750 ml", priceCents: 3000, costCents: 950, stock: 9 },
    ],
  },
  {
    slug: "market-tote",
    title: "Cotton market tote",
    description: "Heavy cotton canvas tote with two long handles. It folds flat.",
    seoTitle: "Heavy cotton market tote",
    seoDescription: "Heavy cotton canvas tote with long handles. One size, natural canvas.",
    brand: "Kiln & Co.",
    image: "/products/tote.png",
    alt: "Cotton market tote",
    collection: "travel",
    views: 96,
    addToCarts: 20,
    checkouts: 11,
    sales: 6,
    variants: [{ sku: "TOTE-NAT", title: "Natural", priceCents: 2200, costCents: 600, stock: 18 }],
  },
  {
    slug: "wool-dryer-balls",
    title: "Wool dryer balls",
    description: "A set of three felted wool balls. This demo row is out of stock so the feed hides it.",
    seoTitle: "Wool dryer balls, set of three",
    seoDescription: "Three felted wool dryer balls. Sample listing, currently out of stock.",
    brand: "Kiln & Co.",
    image: "/products/wool.png",
    alt: "Three wool dryer balls",
    collection: "home",
    views: 18,
    addToCarts: 1,
    checkouts: 0,
    sales: 0,
    variants: [{ sku: "WOOL-3", title: "Set of three", priceCents: 1800, costCents: 500, stock: 0 }],
  },
  {
    slug: "brass-desk-bell",
    title: "Brass desk bell",
    description: "A small brass bell with a felt base. It has been viewed often in this demo and has not sold.",
    seoTitle: "Small brass desk bell",
    seoDescription: "Small brass desk bell with a felt base.",
    brand: "Kiln & Co.",
    image: "/products/bell.png",
    alt: "Small brass desk bell",
    collection: "home",
    views: 220,
    addToCarts: 2,
    checkouts: 0,
    sales: 0,
    variants: [{ sku: "BELL-BRASS", title: "Brass", priceCents: 2400, costCents: 700, stock: 8 }],
  },
];

export async function seedDemo(prisma: PrismaClient = db()): Promise<void> {
  const store = await prisma.store.upsert({
    where: { slug: "kiln" },
    update: {},
    create: {
      slug: "kiln",
      name: "Kiln & Co.",
      tagline: "Stoneware, linen, and a few things for the road.",
      domain: "localhost",
      aliases: "127.0.0.1",
      currency: "USD",
      shippingFlatCents: 695,
      freeShippingThresholdCents: 7500,
      shipToCountries: "US,CA,GB",
      ...policies,
      supportEmail: "hello@example.com",
      analyticsTagId: process.env.ANALYTICS_TAG_ID || null,
    },
  });

  const collections = [
    ["kitchen", "Kitchen", "Things that sit by the kettle."],
    ["home", "Home", "Lamps and a few objects for a desk."],
    ["travel", "Travel", "Bottles and bags that leave the house."],
  ] as const;
  const collectionIds = new Map<string, string>();
  for (const [slug, title, description] of collections) {
    const row = await prisma.collection.upsert({
      where: { storeId_slug: { storeId: store.id, slug } },
      update: {},
      create: { storeId: store.id, slug, title, description },
    });
    collectionIds.set(slug, row.id);
  }

  const demoCountries = ["US", "GB", "DE", "CA", "AU"];
  for (const [index, product] of products.entries()) {
    const existing = await prisma.product.findUnique({
      where: { storeId_slug: { storeId: store.id, slug: product.slug } },
    });
    if (existing) continue;
    const created = await prisma.product.create({
      data: {
        storeId: store.id,
        slug: product.slug,
        title: product.title,
        description: product.description,
        seoTitle: product.seoTitle,
        seoDescription: product.seoDescription,
        brand: product.brand,
        gtin: product.gtin,
        condition: "new",
        status: product.status ?? "active",
        images: { create: [{ url: product.image, alt: product.alt, position: 0 }] },
        variants: {
          create: product.variants.map((variant) => ({
            sku: variant.sku,
            title: variant.title,
            priceCents: variant.priceCents,
            costCents: variant.costCents,
            stock: variant.stock,
            barcode: variant.barcode,
            optionsJson: JSON.stringify({ Option: variant.title }),
          })),
        },
        metric: {
          create: {
            views: product.views,
            addToCarts: product.addToCarts,
            checkouts: product.checkouts,
            sales: product.sales,
          },
        },
        collections: { create: [{ collectionId: collectionIds.get(product.collection)! }] },
      },
    });
    if (product.views) {
      await prisma.analyticsEvent.create({
        data: {
          storeId: store.id,
          type: "page_view",
          path: `/products/${product.slug}`,
          productId: created.id,
          referrer: "https://example.com/journal",
          utmSource: "demo",
          utmMedium: "seed",
          utmCampaign: "sample",
          country: demoCountries[index % demoCountries.length],
        },
      });
    }
  }

  await prisma.supplierCandidate.upsert({
    where: { storeId_connector_externalId: { storeId: store.id, connector: "example", externalId: "EX-MUG-01" } },
    update: {},
    create: {
      storeId: store.id,
      connector: "example",
      externalId: "EX-MUG-01",
      title: "Speckled sample mug",
      costCents: 480,
      shippingCents: 450,
      suggestedPriceCents: 2800,
    },
  });
  await prisma.supplierCandidate.upsert({
    where: { storeId_connector_externalId: { storeId: store.id, connector: "example", externalId: "EX-LOSS" } },
    update: {},
    create: {
      storeId: store.id,
      connector: "example",
      externalId: "EX-LOSS",
      title: "Sample that misses the profit floor",
      costCents: 4000,
      shippingCents: 800,
      suggestedPriceCents: 4200,
    },
  });

  const ownerKey = process.env.SEED_OWNER_API_KEY;
  if (ownerKey) {
    const hash = hashApiKey(ownerKey);
    const found = await prisma.apiKey.findUnique({ where: { hash } });
    if (!found) {
      await prisma.apiKey.create({
        data: { storeId: store.id, name: "Seed owner", prefix: ownerKey.slice(0, 16), hash, scope: "owner" },
      });
    }
  }
}

let bootstrapped = false;

export async function ensureDemo(): Promise<void> {
  if (bootstrapped || process.env.SEED_ON_EMPTY === "false") return;
  if (!process.env.DATABASE_URL) return;
  const count = await db().store.count();
  if (count === 0) await seedDemo();
  bootstrapped = true;
}

import { cookies, headers } from "next/headers";
import { STORE_COOKIE } from "../auth";
import { db } from "../db";
import { matchStore } from "../host";
import { ensureDemo } from "../seed/demo";
import type { Store } from "@prisma/client";

const productInclude = {
  images: { orderBy: { position: "asc" as const } },
  variants: { orderBy: { sku: "asc" as const } },
  metric: true,
  collections: { include: { collection: true } },
};

export type StoreProduct = Awaited<ReturnType<typeof loadProduct>>;

async function loadProduct(id: string) {
  return db().product.findUnique({ where: { id }, include: productInclude });
}

export async function getCurrentStore(): Promise<Store | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    await ensureDemo();
    const headerList = await headers();
    const host = headerList.get("x-forwarded-host") || headerList.get("host") || "localhost";
    const stores = await db().store.findMany();
    return matchStore(stores, host) ?? null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

export async function getAdminStore(): Promise<Store | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    await ensureDemo();
    const jar = await cookies();
    const selected = jar.get(STORE_COOKIE)?.value;
    if (selected) {
      const store = await db().store.findUnique({ where: { id: selected } });
      if (store) return store;
    }
    return (await getCurrentStore()) ?? (await db().store.findFirst());
  } catch (error) {
    console.error(error);
    return null;
  }
}

export function shipTo(store: { shipToCountries: string }): string[] {
  return store.shipToCountries.split(",").map((code) => code.trim()).filter(Boolean);
}

export function isVisible(
  store: { autoHideOutOfStock: boolean },
  product: { status: string; variants: { stock: number }[] },
): boolean {
  if (product.status !== "active") return false;
  if (!store.autoHideOutOfStock) return true;
  return product.variants.some((variant) => variant.stock > 0);
}

export async function visibleProducts(storeId: string, collectionSlug?: string) {
  const store = await db().store.findUnique({ where: { id: storeId } });
  if (!store) return [];
  const products = await db().product.findMany({
    where: {
      storeId,
      status: "active",
      ...(collectionSlug ? { collections: { some: { collection: { slug: collectionSlug } } } } : {}),
    },
    include: productInclude,
    orderBy: { title: "asc" },
  });
  return products.filter((product) => isVisible(store, product));
}

export async function visibleProduct(storeId: string, slug: string) {
  const store = await db().store.findUnique({ where: { id: storeId } });
  if (!store) return null;
  const product = await db().product.findUnique({
    where: { storeId_slug: { storeId, slug } },
    include: productInclude,
  });
  if (!product || !isVisible(store, product)) return null;
  return product;
}

export { productInclude };

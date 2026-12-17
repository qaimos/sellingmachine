import type { Store } from "@prisma/client";
import { db } from "@/lib/db";
import type { QuickPresentation } from "@/lib/quick-setup/present";
import { listQuickDrafts } from "@/lib/quick-setup/present";
import { visibleProducts } from "@/lib/store/current";
import { QuickHome, type QuickShelf, type QuickShelfItem } from "@/components/quick-home";

function toItem(product: {
  id: string;
  slug: string;
  title: string;
  images: { url: string; alt: string }[];
  variants: { priceCents: number; stock: number }[];
  collections?: { collection: { slug: string } }[];
}, draft: boolean): QuickShelfItem & { collectionSlugs: string[] } {
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    draft,
    images: product.images,
    variants: product.variants,
    collectionSlugs: (product.collections ?? []).map((link) => link.collection.slug),
  };
}

export async function QuickStorefront({
  store,
  presentation,
  setup,
  basePath,
  preview,
}: {
  store: Store;
  presentation: QuickPresentation;
  setup: boolean;
  basePath: string;
  preview: boolean;
}) {
  const [drafts, active, collections] = await Promise.all([
    listQuickDrafts(store.id),
    visibleProducts(store.id),
    db().collection.findMany({ where: { storeId: store.id }, orderBy: { title: "asc" } }),
  ]);
  const items = [
    ...drafts.map((product) => toItem(product, true)),
    ...active.map((product) => toItem(product, false)),
  ];
  const shelves: QuickShelf[] = collections.map((collection) => ({
    slug: collection.slug,
    title: collection.title,
    description: collection.description,
    count: items.filter((item) => item.draft && item.collectionSlugs.includes(collection.slug)).length,
  })).filter((shelf) => shelf.count > 0);
  return (
    <QuickHome
      store={store}
      presentation={presentation}
      items={items}
      shelves={shelves}
      setup={setup}
      basePath={basePath}
      preview={preview}
    />
  );
}

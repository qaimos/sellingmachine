import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { QuickStorefront } from "@/components/quick-storefront";
import { loadQuickStore } from "@/lib/quick-setup/present";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ShopPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ setup?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const loaded = await loadQuickStore(slug);
  if (!loaded) notFound();
  return (
    <QuickStorefront
      store={loaded.store}
      presentation={loaded.presentation}
      setup={query.setup === "1"}
      basePath={`/shops/${loaded.store.slug}`}
      preview
    />
  );
}

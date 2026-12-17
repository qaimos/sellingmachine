import type { Metadata } from "next";
import { loadQuickStore } from "@/lib/quick-setup/present";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await loadQuickStore(slug);
  return {
    title: { absolute: loaded ? `${loaded.store.name} · Draft` : "Draft shop" },
    description: loaded?.store.tagline,
    robots: { index: false, follow: false },
  };
}

export default function ShopPreviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}

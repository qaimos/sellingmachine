import Link from "next/link";
import { AdminFrame } from "@/components/admin-frame";
import { db } from "@/lib/db";
import { getAdminStore } from "@/lib/store/current";
import { podSupplierStatuses } from "@/lib/studio/catalog";
import { STUDIO_DESIGNS } from "@/lib/studio/designs";
import { StudioClient } from "./studio-client";

export const dynamic = "force-dynamic";

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store: requested } = await searchParams;
  const stores = await db().store.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, domain: true, currency: true } });
  const adminStore = await getAdminStore();
  const store = stores.find((s) => s.id === requested) ?? stores.find((s) => s.id === adminStore?.id) ?? stores[0];
  if (!store) return <AdminFrame><p>Create a store first.</p></AdminFrame>;
  const suppliers = await podSupplierStatuses(store.id);
  return (
    <AdminFrame>
      <h1>T-shirt studio</h1>
      <p>Design a print-on-demand T-shirt: pick a blank, choose a design, preview it, check the price against the profit floor, and publish it to a shop.</p>
      <StudioClient
        stores={stores}
        storeId={store.id}
        currency={store.currency}
        suppliers={suppliers}
        designs={STUDIO_DESIGNS}
      />
      <p className="muted small">Supplier modules are managed in <Link href="/admin/modules">Admin → Modules</Link>.</p>
    </AdminFrame>
  );
}

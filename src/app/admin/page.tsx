import Link from "next/link";
import { AdminFrame } from "@/components/admin-frame";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getAdminStore } from "@/lib/store/current";

export default async function AdminHome() {
  return (
    <AdminFrame>
      <Dashboard />
    </AdminFrame>
  );
}

async function Dashboard() {
  const store = await getAdminStore();
  if (!store) return <p>No store yet.</p>;
  const [orders, pending, products] = await Promise.all([
    db().order.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 5 }),
    db().suggestion.count({ where: { storeId: store.id, status: "pending" } }),
    db().product.count({ where: { storeId: store.id, status: "active" } }),
  ]);
  return (
    <>
      <h1>{store.name}</h1>
      <p>{products} active products · {pending} suggestions waiting · domain {store.domain}</p>
      <p><Link href="/feeds/google.xml">Product feed</Link> · <Link href="/llms.txt">llms.txt</Link> · <Link href="/api/catalog">Catalog JSON</Link></p>
      <div className="panel">
        <h2>Recent orders</h2>
        <ul>
          {orders.map((order) => (
            <li key={order.id}><Link href={`/admin/orders/${order.id}`}>#{order.number}</Link> {order.status} {formatMoney(order.totalCents, order.currency)}</li>
          ))}
        </ul>
      </div>
    </>
  );
}

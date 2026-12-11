import Link from "next/link";
import { AdminFrame } from "@/components/admin-frame";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getAdminStore } from "@/lib/store/current";

export default async function OrdersPage() {
  const store = await getAdminStore();
  const orders = store ? await db().order.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 50 }) : [];
  return (
    <AdminFrame>
      <h1>Orders</h1>
      <table>
        <thead><tr><th>Number</th><th>Status</th><th>Total</th><th>Tracking</th></tr></thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td><Link href={`/admin/orders/${order.id}`}>#{order.number}</Link></td>
              <td>{order.status}</td>
              <td>{formatMoney(order.totalCents, order.currency)}</td>
              <td>{order.trackingNumber || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </AdminFrame>
  );
}

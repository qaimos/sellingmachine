import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin-frame";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getAdminStore } from "@/lib/store/current";

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await getAdminStore();
  const order = store ? await db().order.findFirst({ where: { id, storeId: store.id }, include: { items: true } }) : null;
  if (!order) notFound();
  return (
    <AdminFrame>
      <h1>Order {order.number}</h1>
      <p>{order.status} · {order.email}</p>
      <p>Profit {order.profitCents == null ? "—" : formatMoney(order.profitCents, order.currency)} · supplier cost {formatMoney(order.supplierCostCents, order.currency)}</p>
      {order.supplierOrderId ? <p>Supplier order {order.supplierOrderId}</p> : null}
      {order.supplierError ? <p className="notice">{order.supplierError}</p> : null}
      {order.emailError ? <p className="notice">{order.emailError}</p> : null}
      {order.trackingNumber ? <p>Tracking {order.trackingNumber} {order.trackingUrl ? <a href={order.trackingUrl}>link</a> : null}</p> : null}
      <ul>
        {order.items.map((item) => <li key={item.id}>{item.title} × {item.quantity}</li>)}
      </ul>
      <pre>{order.shippingAddressJson}</pre>
    </AdminFrame>
  );
}

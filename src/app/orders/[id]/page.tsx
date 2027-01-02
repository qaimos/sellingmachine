import { notFound } from "next/navigation";
import { Chrome } from "@/components/chrome";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getCurrentStore } from "@/lib/store/current";

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await getCurrentStore();
  if (!store) notFound();
  const order = await db().order.findFirst({ where: { id, storeId: store.id }, include: { items: true } });
  if (!order) notFound();
  return (
    <Chrome store={store}>
      <div className="wrap" style={{ padding: "28px 0 64px" }}>
        <p className="kicker">Order {order.number}</p>
        <h1>{order.status === "paid" || order.status === "fulfilled" ? "Payment received" : "Waiting for payment confirmation"}</h1>
        {order.status === "pending" ? (
          <p>Stripe notifies the store when payment finishes. If you closed the window early, the receipt still arrives after the webhook.</p>
        ) : null}
        {order.status === "failed" ? <p>The payment did not complete.</p> : null}
        {order.status === "refunded" || order.status === "cancelled" ? <p>This order was cancelled and refunded.</p> : null}
        {order.status === "partially_refunded" ? <p>This order was partially refunded.</p> : null}
        <ul>
          {order.items.map((item) => (
            <li key={item.id}>{item.title} × {item.quantity} — {formatMoney(item.priceCents * item.quantity, order.currency)}</li>
          ))}
        </ul>
        <p>Total {formatMoney(order.totalCents, order.currency)}</p>
        {order.trackingNumber ? (
          <p>Tracking {order.trackingNumber}{order.carrier ? ` via ${order.carrier}` : ""}{order.trackingUrl ? <> · <a href={order.trackingUrl}>Track parcel</a></> : null}</p>
        ) : null}
      </div>
    </Chrome>
  );
}

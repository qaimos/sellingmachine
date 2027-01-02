import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin-frame";
import { saveTracking } from "@/lib/admin/actions";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getAdminStore } from "@/lib/store/current";
import { REFUNDABLE_STATUSES } from "@/lib/orders/refund";
import { RefundForm } from "./refund-form";

export default async function AdminOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; refundConfirm?: string; amount?: string; reason?: string; refundError?: string; refunded?: string; refundWarning?: string; refundEmailError?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const store = await getAdminStore();
  const order = store ? await db().order.findFirst({ where: { id, storeId: store.id }, include: { items: true } }) : null;
  if (!order) notFound();
  return (
    <AdminFrame>
      <h1>Order {order.number}</h1>
      <p>{order.status} · {order.email}</p>
      {query.saved ? <p>Tracking saved.</p> : null}
      {query.refunded ? <p className="notice">Refunded {formatMoney(Number(query.refunded) || 0, order.currency)} to the customer.</p> : null}
      {query.refundWarning ? <p className="notice"><strong>Warning:</strong> {query.refundWarning}</p> : null}
      {query.refundEmailError ? <p className="notice">The refund went through, but the customer email failed: {query.refundEmailError}</p> : null}
      {query.refundError ? <p className="notice">{query.refundError}</p> : null}
      <p>Profit {order.profitCents == null ? "—" : formatMoney(order.profitCents, order.currency)} · supplier cost {formatMoney(order.supplierCostCents, order.currency)}</p>
      {order.supplierOrderId ? <p>Supplier order {order.supplierOrderId}</p> : null}
      {order.supplierError ? <p className="notice">{order.supplierError}</p> : null}
      {order.emailError ? <p className="notice">{order.emailError}</p> : null}
      {order.refundedCents > 0 ? (
        <p>
          Refunded {formatMoney(order.refundedCents, order.currency)} of {formatMoney(order.totalCents, order.currency)}
          {order.refundedAt ? ` on ${order.refundedAt.toISOString().slice(0, 10)}` : ""}
          {order.refundReason ? ` · reason: ${order.refundReason}` : ""}
        </p>
      ) : null}
      {order.supplierCancelStatus ? (
        <p className={order.supplierCancelStatus === "not_cancelled" ? "notice" : undefined}>
          Supplier cancellation: {order.supplierCancelStatus.replace(/_/g, " ")}{order.supplierCancelNote ? ` · ${order.supplierCancelNote}` : ""}
        </p>
      ) : null}
      {order.trackingNumber ? <p>Tracking {order.trackingNumber} {order.trackingUrl ? <a href={order.trackingUrl}>link</a> : null}</p> : null}
      <ul>
        {order.items.map((item) => <li key={item.id}>{item.title} × {item.quantity}</li>)}
      </ul>
      <form action={saveTracking} className="stack panel">
        <h2>Tracking</h2>
        <input type="hidden" name="id" value={order.id} />
        <label>Tracking number <input name="trackingNumber" defaultValue={order.trackingNumber ?? ""} /></label>
        <label>Tracking URL <input name="trackingUrl" defaultValue={order.trackingUrl ?? ""} /></label>
        <label>Carrier <input name="carrier" defaultValue={order.carrier ?? ""} /></label>
        <button className="btn" type="submit">Save tracking</button>
      </form>
      {REFUNDABLE_STATUSES.includes(order.status) && order.refundedCents < order.totalCents ? (
        <RefundForm
          orderId={order.id}
          orderNumber={order.number}
          currency={order.currency}
          remainingCents={order.totalCents - order.refundedCents}
          confirm={query.refundConfirm === "1"}
          amount={query.amount ?? ""}
          reason={query.reason ?? ""}
          amountCents={Math.round(Number(query.amount || 0) * 100)}
        />
      ) : null}
      <pre>{order.shippingAddressJson}</pre>
    </AdminFrame>
  );
}

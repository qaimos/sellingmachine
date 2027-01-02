import Link from "next/link";
import { cancelAndRefund } from "@/lib/admin/actions";
import { formatMoney } from "@/lib/money";

export function RefundForm(props: {
  orderId: string;
  orderNumber: number;
  currency: string;
  remainingCents: number;
  confirm: boolean;
  amount: string;
  reason: string;
  amountCents: number;
}) {
  const { orderId, currency, remainingCents } = props;
  if (props.confirm) {
    const full = props.amountCents >= remainingCents;
    return (
      <form action={cancelAndRefund} className="stack panel">
        <h2>Confirm {full ? "cancel & refund" : "partial refund"}</h2>
        <p>
          Refund <strong>{formatMoney(props.amountCents, currency)}</strong> of order {props.orderNumber} to the customer through Stripe.
          {full ? " The order will be cancelled and the supplier order cancelled where the supplier allows it." : " This is a partial refund, so the supplier order is left as it is."}
          {" "}The customer is emailed about the refund.
        </p>
        {props.reason ? <p>Reason: {props.reason}</p> : null}
        <p>This cannot be undone.</p>
        <input type="hidden" name="id" value={orderId} />
        <input type="hidden" name="amount" value={props.amount} />
        <input type="hidden" name="reason" value={props.reason} />
        <input type="hidden" name="confirm" value="yes" />
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button className="btn" type="submit">{full ? "Yes, cancel & refund" : "Yes, refund"} {formatMoney(props.amountCents, currency)}</button>
          <Link href={`/admin/orders/${orderId}`}>Go back</Link>
        </div>
      </form>
    );
  }
  return (
    <form action={cancelAndRefund} className="stack panel">
      <h2>Cancel &amp; refund</h2>
      <p>Refunds the customer through Stripe. Leave the amount empty to refund the full {formatMoney(remainingCents, currency)} remaining and cancel the order.</p>
      <input type="hidden" name="id" value={orderId} />
      <label>Refund amount ({currency}) <input name="amount" inputMode="decimal" placeholder={(remainingCents / 100).toFixed(2)} defaultValue={props.amount} /></label>
      <label>Reason (optional, shown to the customer) <input name="reason" maxLength={500} defaultValue={props.reason} /></label>
      <button className="btn" type="submit">Cancel &amp; refund…</button>
    </form>
  );
}

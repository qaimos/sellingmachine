import { formatMoney } from "@/lib/money";

/** Honest free-shipping progress. Shows the store's real rule, never a made-up timer or stock count. */
export function ShippingBar({
  subtotalCents,
  thresholdCents,
  flatCents,
  currency,
}: {
  subtotalCents: number;
  thresholdCents: number | null;
  flatCents: number;
  currency: string;
}) {
  if (!thresholdCents) return null;
  const remaining = Math.max(0, thresholdCents - subtotalCents);
  const pct = Math.min(100, Math.round((subtotalCents / thresholdCents) * 100));
  return (
    <div className="shipbar" role="status">
      <p>
        {remaining === 0 ? (
          <strong>You have free US shipping.</strong>
        ) : subtotalCents === 0 ? (
          <>Free US shipping on orders of <strong>{formatMoney(thresholdCents, currency)}</strong> or more. Otherwise {formatMoney(flatCents, currency)}.</>
        ) : (
          <>Add <strong>{formatMoney(remaining, currency)}</strong> more for free US shipping.</>
        )}
      </p>
      <div className="shipbar-track" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

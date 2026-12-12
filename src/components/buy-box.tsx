"use client";

import { useMemo, useState } from "react";

type V = { id: string; title: string; priceCents: number; stock: number; imageUrl: string | null };

function money(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

export function BuyBox({
  variants,
  currency,
  action,
  shippingFlatCents,
  freeThresholdCents,
  maxPerOrder = 10,
}: {
  variants: V[];
  currency: string;
  action: (formData: FormData) => void | Promise<void>;
  shippingFlatCents: number;
  freeThresholdCents: number | null;
  maxPerOrder?: number;
}) {
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const variant = useMemo(() => variants.find((v) => v.id === variantId) ?? variants[0], [variants, variantId]);
  if (!variant) return <p className="notice">This product is currently unavailable.</p>;
  const max = Math.max(1, Math.min(maxPerOrder, variant.stock));
  const q = Math.min(qty, max);
  const total = variant.priceCents * q;
  const remaining = freeThresholdCents ? Math.max(0, freeThresholdCents - total) : 0;
  const ships = freeThresholdCents && total >= freeThresholdCents ? 0 : shippingFlatCents;
  const prices = variants.map((v) => v.priceCents);
  const samePrice = Math.min(...prices) === Math.max(...prices);

  return (
    <form action={action} className="buybox">
      <p className="buy-price">
        <span>{money(variant.priceCents, currency)}</span>
        {!samePrice ? <small>price varies by option</small> : null}
      </p>
      {variants.length > 1 ? (
        <label className="field">
          <span>Option</span>
          {variants.length <= 6 ? (
            <span className="chips" role="radiogroup">
              {variants.map((v) => (
                <label key={v.id} className={`chip${v.id === variant.id ? " on" : ""}`}>
                  <input type="radio" name="variantChoice" checked={v.id === variant.id} onChange={() => { setVariantId(v.id); setQty(1); }} />
                  {v.title}
                  {!samePrice ? <em> · {money(v.priceCents, currency)}</em> : null}
                </label>
              ))}
            </span>
          ) : (
            <select value={variant.id} onChange={(event) => { setVariantId(event.target.value); setQty(1); }}>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>{v.title}{!samePrice ? ` — ${money(v.priceCents, currency)}` : ""}</option>
              ))}
            </select>
          )}
        </label>
      ) : null}
      <input type="hidden" name="variantId" value={variant.id} />
      <div className="field">
        <span id="qty-label">Quantity</span>
        <div className="qty" role="group" aria-labelledby="qty-label">
          <button type="button" aria-label="Decrease quantity" onClick={() => setQty(Math.max(1, q - 1))} disabled={q <= 1}>−</button>
          <input name="quantity" type="number" inputMode="numeric" min={1} max={max} value={q} aria-label="Quantity" onChange={(event) => setQty(Math.min(max, Math.max(1, Number(event.target.value) || 1)))} />
          <button type="button" aria-label="Increase quantity" onClick={() => setQty(Math.min(max, q + 1))} disabled={q >= max}>+</button>
        </div>
        <small className="muted">Up to {max} per order</small>
      </div>
      <p className="line-total">
        <span>Item total</span> <strong>{money(total, currency)}</strong>
      </p>
      <p className="muted small">
        {ships === 0 ? "This order qualifies for free US shipping." : `US shipping ${money(shippingFlatCents, currency)}. Add ${money(remaining, currency)} more for free shipping.`}
      </p>
      <div className="cta-row">
        <button className="btn primary" type="submit" name="intent" value="cart">Add to cart</button>
        <button className="btn ghost" type="submit" name="intent" value="buy">Buy now</button>
      </div>
    </form>
  );
}

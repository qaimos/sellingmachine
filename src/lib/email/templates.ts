import { formatMoney } from "../money";

export type EmailLine = { title: string; quantity: number; priceCents: number };

export type OrderEmail = {
  storeName: string;
  orderNumber: number;
  email: string;
  currency: string;
  lines: EmailLine[];
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  orderUrl: string;
  supportEmail?: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

export function renderOrderConfirmation(input: OrderEmail): RenderedEmail {
  const subject = `Order ${input.orderNumber} confirmed at ${input.storeName}`;
  const rows = input.lines
    .map(
      (line) =>
        `<tr><td style="padding:8px 0;font-size:16px;">${escapeHtml(line.title)} × ${line.quantity}</td><td style="padding:8px 0;font-size:16px;text-align:right;">${formatMoney(line.priceCents * line.quantity, input.currency)}</td></tr>`,
    )
    .join("");
  const html = layout({
    title: subject,
    preheader: `We received order ${input.orderNumber}.`,
    body: `
      <h1 style="font-size:24px;line-height:1.3;margin:0 0 12px;">Order ${input.orderNumber} is confirmed</h1>
      <p style="font-size:16px;line-height:1.5;margin:0 0 16px;">Thanks for ordering from ${escapeHtml(input.storeName)}. We'll email you again when it ships.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        <thead><tr><th scope="col" align="left" style="font-size:14px;text-align:left;">Item</th><th scope="col" align="right" style="font-size:14px;text-align:right;">Amount</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="font-size:16px;line-height:1.5;">Subtotal ${formatMoney(input.subtotalCents, input.currency)}<br>Shipping ${formatMoney(input.shippingCents, input.currency)}<br><strong>Total ${formatMoney(input.totalCents, input.currency)}</strong></p>
      <p style="margin:24px 0;"><a href="${escapeHtml(input.orderUrl)}" style="background:#1c1915;color:#f4efe6;padding:12px 18px;text-decoration:none;display:inline-block;font-size:16px;">View your order</a></p>
      <p style="font-size:14px;line-height:1.5;color:#3f3a34;">You received this because you placed an order at ${escapeHtml(input.storeName)}.${input.supportEmail ? ` Questions: ${escapeHtml(input.supportEmail)}.` : ""}</p>
    `,
  });
  const text = [
    subject,
    "",
    ...input.lines.map((line) => `${line.title} x ${line.quantity} — ${formatMoney(line.priceCents * line.quantity, input.currency)}`),
    `Subtotal ${formatMoney(input.subtotalCents, input.currency)}`,
    `Shipping ${formatMoney(input.shippingCents, input.currency)}`,
    `Total ${formatMoney(input.totalCents, input.currency)}`,
    input.orderUrl,
  ].join("\n");
  return { subject, html, text };
}

export function renderShippingUpdate(input: OrderEmail & { trackingNumber: string; trackingUrl?: string; carrier?: string }): RenderedEmail {
  const subject = `Order ${input.orderNumber} has shipped`;
  const tracking = input.trackingUrl
    ? `<p style="font-size:16px;"><a href="${escapeHtml(input.trackingUrl)}">Track ${escapeHtml(input.trackingNumber)}</a></p>`
    : `<p style="font-size:16px;">Tracking number: ${escapeHtml(input.trackingNumber)}</p>`;
  const html = layout({
    title: subject,
    preheader: `Tracking ${input.trackingNumber}`,
    body: `
      <h1 style="font-size:24px;line-height:1.3;margin:0 0 12px;">Order ${input.orderNumber} has shipped</h1>
      <p style="font-size:16px;line-height:1.5;">${input.carrier ? `${escapeHtml(input.carrier)} is carrying this parcel. ` : ""}Your tracking number is <strong>${escapeHtml(input.trackingNumber)}</strong>.</p>
      ${tracking}
      <p style="margin:24px 0;"><a href="${escapeHtml(input.orderUrl)}" style="background:#1c1915;color:#f4efe6;padding:12px 18px;text-decoration:none;display:inline-block;font-size:16px;">View your order</a></p>
    `,
  });
  const text = `${subject}\n\nTracking: ${input.trackingNumber}\n${input.trackingUrl || input.orderUrl}`;
  return { subject, html, text };
}

function layout(input: { title: string; preheader: string; body: string }): string {
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(input.title)}</title>
  </head>
  <body style="margin:0;background:#f4efe6;color:#1c1915;">
    <div lang="en" dir="ltr" style="display:none;max-height:0;overflow:hidden;">${escapeHtml(input.preheader)}</div>
    <div lang="en" dir="ltr" style="max-width:560px;margin:0 auto;padding:24px;font-family:Georgia, 'Times New Roman', serif;">
      ${input.body}
    </div>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeHtmlLocal(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type AbandonedEmail = {
  storeName: string;
  currency: string;
  lines: EmailLine[];
  storeUrl: string;
  supportEmail?: string;
};

/** Calm reminder for a checkout that expired unpaid. No discounts, no urgency, no countdowns. */
export function renderAbandonedCheckout(input: AbandonedEmail): RenderedEmail {
  const subject = `Your ${input.storeName} checkout wasn't completed`;
  const rows = input.lines
    .map(
      (line) =>
        `<tr><td style="padding:8px 0;font-size:16px;">${escapeHtmlLocal(line.title)} × ${line.quantity}</td><td style="padding:8px 0;font-size:16px;text-align:right;">${formatMoney(line.priceCents * line.quantity, input.currency)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f7f4ee;font-family:Arial,Helvetica,sans-serif;color:#1f2a2e;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px;">
    <p style="font-size:14px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 12px;">${escapeHtmlLocal(input.storeName)}</p>
    <h1 style="font-size:22px;line-height:1.3;margin:0 0 12px;">You left some items at checkout</h1>
    <p style="font-size:16px;line-height:1.5;margin:0 0 16px;">Your checkout at ${escapeHtmlLocal(input.storeName)} ended before payment, so nothing was charged. If you still want these items, you can finish whenever it suits you.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tbody>${rows}</tbody></table>
    <p style="margin:24px 0;"><a href="${escapeHtmlLocal(input.storeUrl)}" style="background:#1f2a2e;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block;font-size:16px;">Return to ${escapeHtmlLocal(input.storeName)}</a></p>
    <p style="font-size:14px;line-height:1.5;color:#5d6669;">If you decided not to order, you can ignore this email. We won't send another reminder for this checkout.${input.supportEmail ? ` Questions? Reply or write to ${escapeHtmlLocal(input.supportEmail)}.` : ""}</p>
  </div>
</body></html>`;
  const text = [
    subject,
    "",
    `Your checkout at ${input.storeName} ended before payment, so nothing was charged. If you still want these items:`,
    ...input.lines.map((line) => `- ${line.title} x ${line.quantity}`),
    "",
    input.storeUrl,
    "",
    "If you decided not to order, you can ignore this email.",
  ].join("\n");
  return { subject, html, text };
}

export type RefundEmailInput = {
  storeName: string;
  orderNumber: number;
  currency: string;
  amountCents: number;
  totalRefundedCents: number;
  orderTotalCents: number;
  full: boolean;
  reason?: string | null;
  orderUrl?: string;
  supportEmail?: string;
};

/** Honest cancellation/refund notice: says what was refunded and that the bank can take several days. */
export function renderRefundNotice(input: RefundEmailInput): RenderedEmail {
  const amount = formatMoney(input.amountCents, input.currency);
  const subject = input.full
    ? `Order ${input.orderNumber} cancelled and refunded`
    : `Partial refund for order ${input.orderNumber}`;
  const intro = input.full
    ? `We've cancelled your order ${input.orderNumber} at ${input.storeName} and refunded ${amount} to your original payment method.`
    : `We've issued a partial refund of ${amount} for your order ${input.orderNumber} at ${input.storeName}, returned to your original payment method.`;
  const totals = input.full
    ? ""
    : `So far ${formatMoney(input.totalRefundedCents, input.currency)} of the ${formatMoney(input.orderTotalCents, input.currency)} order total has been refunded.`;
  const timing = "Refunds usually appear within 5 to 10 business days, depending on your bank or card issuer.";
  const reason = input.reason ? `Reason: ${input.reason}` : "";
  const html = layout({
    title: subject,
    preheader: `${amount} refunded for order ${input.orderNumber}.`,
    body: `
      <h1 style="font-size:24px;line-height:1.3;margin:0 0 12px;">${escapeHtml(subject)}</h1>
      <p style="font-size:16px;line-height:1.5;">${escapeHtml(intro)}</p>
      ${totals ? `<p style="font-size:16px;line-height:1.5;">${escapeHtml(totals)}</p>` : ""}
      ${reason ? `<p style="font-size:16px;line-height:1.5;">${escapeHtml(reason)}</p>` : ""}
      <p style="font-size:16px;line-height:1.5;">${escapeHtml(timing)}</p>
      ${input.orderUrl ? `<p style="margin:24px 0;"><a href="${escapeHtml(input.orderUrl)}" style="background:#1c1915;color:#f4efe6;padding:12px 18px;text-decoration:none;display:inline-block;font-size:16px;">View your order</a></p>` : ""}
      <p style="font-size:14px;line-height:1.5;color:#3f3a34;">${input.supportEmail ? `Questions: ${escapeHtml(input.supportEmail)}.` : ""}</p>
    `,
  });
  const text = [subject, "", intro, totals, reason, timing, input.orderUrl || ""].filter(Boolean).join("\n");
  return { subject, html, text };
}

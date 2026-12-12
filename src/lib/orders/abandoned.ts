import { renderAbandonedCheckout } from "../email/templates";
import { fromAddress, sendTransactional } from "../email/send";
import { db } from "../db";

export type ExpiredSession = {
  id?: string;
  client_reference_id?: string | null;
  metadata?: { orderId?: string } | null;
  customer_email?: string | null;
  customer_details?: { email?: string | null } | null;
};

const ALERT_TO = process.env.ABANDONED_ALERT_EMAIL || "info@qaimos.co.uk";

/**
 * Marks an unpaid, expired checkout as abandoned and emails the shopper once.
 * The pending -> abandoned update is conditional, so webhook retries never send a second email.
 */
export async function handleExpiredCheckout(session: ExpiredSession) {
  const orderId = session.metadata?.orderId || session.client_reference_id || null;
  if (!orderId) return { outcome: "ignored", reason: "missing_order" };
  const order = await db().order.findUnique({
    where: { id: orderId },
    include: { items: true, store: true },
  });
  if (!order) return { outcome: "unknown" };
  if (order.status !== "pending") return { outcome: "already", status: order.status };

  const claimed = await db().order.updateMany({ where: { id: order.id, status: "pending" }, data: { status: "abandoned" } });
  if (claimed.count === 0) return { outcome: "already" };

  const email = (session.customer_details?.email || session.customer_email || order.email || "").trim();
  const hasEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !email.endsWith("@checkout.invalid");
  const storeUrl = `https://${order.store.domain}`;
  const lines = order.items.map((item) => ({ title: item.title, quantity: item.quantity, priceCents: item.priceCents }));
  const from = fromAddress(order.store.name);
  const errors: string[] = [];

  if (hasEmail) {
    const rendered = renderAbandonedCheckout({
      storeName: order.store.name,
      currency: order.currency,
      lines,
      storeUrl,
      supportEmail: order.store.supportEmail || undefined,
    });
    const sent = await sendTransactional({
      to: email,
      from,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: order.store.supportEmail || undefined,
      idempotencyKey: `abandoned-checkout/${order.id}`,
    });
    if ("error" in sent && sent.error) errors.push(`customer: ${sent.error}`);
    if ("skipped" in sent && sent.skipped) errors.push(`customer skipped: ${sent.reason}`);
  }

  const summary = lines.map((line) => `${line.title} x ${line.quantity}`).join("; ");
  const alertText = `${order.store.name}: checkout for order ${order.number} expired without payment.\nItems: ${summary}\nTotal: ${(order.totalCents / 100).toFixed(2)} ${order.currency}\nCustomer email: ${hasEmail ? email : "not provided"}\nReminder sent: ${hasEmail ? "yes" : "no (no email to send to)"}`;
  const alert = await sendTransactional({
    to: ALERT_TO,
    from,
    subject: `[${order.store.name}] Abandoned checkout, order ${order.number}`,
    html: `<pre style="font-family:Arial,sans-serif;white-space:pre-wrap;">${alertText.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`,
    text: alertText,
    idempotencyKey: `abandoned-alert/${order.id}`,
  });
  if ("error" in alert && alert.error) errors.push(`alert: ${alert.error}`);
  if (errors.length) {
    await db().order.update({ where: { id: order.id }, data: { emailError: errors.join(" | ").slice(0, 500) } });
  }
  return { outcome: "abandoned", emailed: hasEmail, errors };
}

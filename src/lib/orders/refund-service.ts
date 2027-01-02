import { db } from "../db";
import { getStripe } from "../stripe/client";
import { fromAddress, sendTransactional } from "../email/send";
import { renderRefundNotice } from "../email/templates";
import { cancelSupplierOrder } from "./supplier-cancel";
import { refundOrder, type RefundDeps, type RefundInput, type RefundOrderRecord, type RefundResult } from "./refund";

function prismaRefundStore(): RefundDeps["store"] {
  return {
    async findOrder(storeId, idOrNumber) {
      const number = /^\d+$/.test(idOrNumber) ? Number(idOrNumber) : -1;
      const order = await db().order.findFirst({
        where: { storeId, OR: [{ id: idOrNumber }, { number }] },
        include: { items: true, store: true },
      });
      return order as RefundOrderRecord | null;
    },
    async acquireLock(orderId, now, staleBefore) {
      const claimed = await db().order.updateMany({
        where: { id: orderId, OR: [{ refundLockAt: null }, { refundLockAt: { lt: staleBefore } }] },
        data: { refundLockAt: now },
      });
      return claimed.count === 1;
    },
    async releaseLock(orderId) {
      await db().order.update({ where: { id: orderId }, data: { refundLockAt: null } });
    },
    async update(orderId, patch) {
      await db().order.update({ where: { id: orderId }, data: patch });
    },
  };
}

function stripeRefundGateway(): RefundDeps["gateway"] {
  return {
    async paymentIntentForSession(sessionId) {
      const session = await getStripe().checkout.sessions.retrieve(sessionId);
      const pi = session.payment_intent;
      return typeof pi === "string" ? pi : pi?.id ?? null;
    },
    async refundedOnStripe(paymentIntentId) {
      const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
      const charge = intent.latest_charge;
      return charge && typeof charge !== "string" ? charge.amount_refunded : 0;
    },
    async createRefund({ paymentIntentId, amountCents, idempotencyKey, metadata }) {
      const refund = await getStripe().refunds.create(
        { payment_intent: paymentIntentId, amount: amountCents, metadata },
        { idempotencyKey },
      );
      return { id: refund.id, status: refund.status };
    },
  };
}

export function refundDeps(): RefundDeps {
  return {
    store: prismaRefundStore(),
    gateway: stripeRefundGateway(),
    cancelSupplier: cancelSupplierOrder,
    async sendEmail({ order, amountCents, totalRefundedCents, full, reason, origin }) {
      if (!order.email || order.email.endsWith("@checkout.invalid")) return;
      const rendered = renderRefundNotice({
        storeName: order.store.name,
        orderNumber: order.number,
        currency: order.currency,
        amountCents,
        totalRefundedCents,
        orderTotalCents: order.totalCents,
        full,
        reason,
        orderUrl: origin ? `${origin}/orders/${order.id}` : undefined,
        supportEmail: order.store.supportEmail || process.env.EMAIL_REPLY_TO,
      });
      const result = await sendTransactional({
        to: order.email,
        from: fromAddress(order.store.name),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        replyTo: process.env.EMAIL_REPLY_TO || order.store.supportEmail || undefined,
        idempotencyKey: `order-refund/${order.id}/${totalRefundedCents}`,
      });
      if (result.skipped) return { error: result.reason };
      if (result.error) return { error: result.error };
    },
  };
}

export function refundOrderForStore(input: RefundInput): Promise<RefundResult> {
  return refundOrder(input, refundDeps());
}

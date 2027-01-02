import { formatMoney } from "../money";
import type { SupplierCancelOutcome, SupplierCanceller } from "./supplier-cancel";

export const REFUNDABLE_STATUSES = ["paid", "fulfilled", "partially_refunded"];
const LOCK_STALE_MS = 2 * 60_000;

export type RefundOrderRecord = {
  id: string;
  storeId: string;
  number: number;
  email: string;
  status: string;
  currency: string;
  totalCents: number;
  stripeSessionId: string | null;
  supplierConnector: string | null;
  supplierOrderId: string | null;
  supplierError: string | null;
  refundedCents: number;
  refundReason: string | null;
  stripeRefundIds: string | null;
  supplierCancelStatus: string | null;
  supplierCancelNote: string | null;
  store: { name: string; supportEmail: string | null };
  items: { title: string; quantity: number; priceCents: number }[];
};

export type RefundPatch = Partial<{
  status: string;
  refundedCents: number;
  refundedAt: Date;
  cancelledAt: Date;
  refundReason: string | null;
  stripeRefundIds: string;
  supplierCancelStatus: string;
  supplierCancelNote: string;
  emailError: string | null;
  refundLockAt: Date | null;
}>;

export type RefundStore = {
  findOrder(storeId: string, idOrNumber: string): Promise<RefundOrderRecord | null>;
  /** Sets refundLockAt when it is empty or older than staleBefore. Returns true when this caller got the lock. */
  acquireLock(orderId: string, now: Date, staleBefore: Date): Promise<boolean>;
  releaseLock(orderId: string): Promise<void>;
  update(orderId: string, patch: RefundPatch): Promise<void>;
};

export type RefundGateway = {
  /** PaymentIntent id for a Checkout Session, or null when the session has none. */
  paymentIntentForSession(sessionId: string): Promise<string | null>;
  /** Total already refunded on this PaymentIntent according to Stripe, in cents. */
  refundedOnStripe(paymentIntentId: string): Promise<number>;
  createRefund(input: { paymentIntentId: string; amountCents: number; idempotencyKey: string; metadata: Record<string, string> }): Promise<{ id: string; status: string | null }>;
};

export type RefundEmail = {
  order: RefundOrderRecord;
  amountCents: number;
  totalRefundedCents: number;
  full: boolean;
  reason: string | null;
  origin?: string;
};

export type RefundDeps = {
  store: RefundStore;
  gateway: RefundGateway;
  cancelSupplier: SupplierCanceller;
  sendEmail(input: RefundEmail): Promise<{ error?: string } | void>;
  now?: () => Date;
};

export type RefundInput = {
  storeId: string;
  orderId: string;
  /** Refund amount in cents. Omit or null for the full remaining amount. */
  amountCents?: number | null;
  reason?: string | null;
  origin?: string;
};

export type RefundResult =
  | {
      ok: true;
      orderId: string;
      orderNumber: number;
      status: string;
      refundId: string;
      amountCents: number;
      totalRefundedCents: number;
      currency: string;
      full: boolean;
      supplierCancel: { status: string; note: string };
      warning: string | null;
      emailError: string | null;
    }
  | { ok: false; error: string };

/** Parses a money amount typed by an admin ("12.50") into cents. Empty means "full remaining amount". */
export function parseRefundAmount(value: unknown): { ok: true; amountCents: number | null } | { ok: false; error: string } {
  if (value == null) return { ok: true, amountCents: null };
  const text = String(value).trim().replace(/^[$£€]\s*/, "");
  if (!text) return { ok: true, amountCents: null };
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false, error: "Enter the refund amount as a number, for example 12.50." };
  return { ok: true, amountCents: Math.round(Number(text) * 100) };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function refundOrder(input: RefundInput, deps: RefundDeps): Promise<RefundResult> {
  const now = deps.now?.() ?? new Date();
  const order = await deps.store.findOrder(input.storeId, input.orderId);
  if (!order) return { ok: false, error: "Order not found." };

  if (order.status === "refunded" || order.status === "cancelled" || order.refundedCents >= order.totalCents) {
    return { ok: false, error: `Order ${order.number} has already been fully refunded (${formatMoney(order.refundedCents, order.currency)}).` };
  }
  if (!REFUNDABLE_STATUSES.includes(order.status)) {
    return { ok: false, error: `Order ${order.number} is ${order.status}, so there is no payment to refund.` };
  }
  if (!order.stripeSessionId) {
    return { ok: false, error: `Order ${order.number} has no Stripe payment recorded, so it cannot be refunded here.` };
  }

  const remaining = order.totalCents - order.refundedCents;
  const amount = input.amountCents == null ? remaining : input.amountCents;
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: "The refund amount must be more than zero." };
  if (amount > remaining) {
    return { ok: false, error: `The refund amount is more than the ${formatMoney(remaining, order.currency)} still refundable on order ${order.number}.` };
  }
  const reason = input.reason?.trim().slice(0, 500) || null;

  const locked = await deps.store.acquireLock(order.id, now, new Date(now.getTime() - LOCK_STALE_MS));
  if (!locked) return { ok: false, error: `A refund for order ${order.number} is already in progress. Wait a moment and reload the order.` };

  try {
    // Re-read under the lock so a refund that finished a moment ago is seen.
    const fresh = (await deps.store.findOrder(input.storeId, order.id)) ?? order;
    if (fresh.refundedCents !== order.refundedCents || !REFUNDABLE_STATUSES.includes(fresh.status)) {
      return { ok: false, error: `Order ${order.number} changed while refunding. Reload the order and check its refund status.` };
    }

    const paymentIntentId = await deps.gateway.paymentIntentForSession(order.stripeSessionId);
    if (!paymentIntentId) return { ok: false, error: `Stripe has no payment for order ${order.number}, so it cannot be refunded.` };

    // Catch refunds made outside the shop (for example directly in the Stripe Dashboard).
    const stripeRefunded = await deps.gateway.refundedOnStripe(paymentIntentId);
    if (stripeRefunded > order.refundedCents) {
      const stripeRemaining = Math.max(0, order.totalCents - stripeRefunded);
      return {
        ok: false,
        error: `Stripe shows ${formatMoney(stripeRefunded, order.currency)} already refunded on order ${order.number}, which is more than the shop has recorded. Check the payment in Stripe before refunding again (${formatMoney(stripeRemaining, order.currency)} left according to Stripe).`,
      };
    }

    let refund: { id: string; status: string | null };
    try {
      refund = await deps.gateway.createRefund({
        paymentIntentId,
        amountCents: amount,
        idempotencyKey: `refund/${order.id}/${order.refundedCents}/${amount}`,
        metadata: { orderId: order.id, orderNumber: String(order.number), ...(reason ? { reason } : {}) },
      });
    } catch (error) {
      return { ok: false, error: `Stripe refused the refund: ${errorMessage(error)}` };
    }
    if (refund.status === "failed" || refund.status === "canceled") {
      return { ok: false, error: `Stripe reported the refund as ${refund.status}. Nothing was recorded.` };
    }

    const totalRefunded = order.refundedCents + amount;
    const full = totalRefunded >= order.totalCents;
    const status = full ? "refunded" : "partially_refunded";

    let supplier: { status: string; note: string };
    if (!full) {
      supplier = { status: "skipped", note: "Partial refund: the supplier order was left as it is." };
    } else if (order.supplierCancelStatus === "cancelled") {
      supplier = { status: "cancelled", note: order.supplierCancelNote || "Supplier order already cancelled." };
    } else {
      try {
        const outcome: SupplierCancelOutcome = await deps.cancelSupplier({
          storeId: order.storeId,
          supplierConnector: order.supplierConnector,
          supplierOrderId: order.supplierOrderId,
          supplierError: order.supplierError,
        });
        supplier = outcome;
      } catch (error) {
        supplier = { status: "not_cancelled", note: `Supplier cancellation failed: ${errorMessage(error)}` };
      }
    }

    const ids = [...(order.stripeRefundIds ? order.stripeRefundIds.split(",").filter(Boolean) : []), refund.id];
    await deps.store.update(order.id, {
      status,
      refundedCents: totalRefunded,
      refundedAt: now,
      ...(full ? { cancelledAt: now } : {}),
      refundReason: reason ?? order.refundReason,
      stripeRefundIds: ids.join(","),
      supplierCancelStatus: supplier.status,
      supplierCancelNote: supplier.note.slice(0, 1000),
    });

    let emailError: string | null = null;
    try {
      const sent = await deps.sendEmail({ order: { ...order, status }, amountCents: amount, totalRefundedCents: totalRefunded, full, reason, origin: input.origin });
      if (sent && sent.error) emailError = sent.error;
    } catch (error) {
      emailError = errorMessage(error);
    }
    if (emailError) await deps.store.update(order.id, { emailError: `refund email: ${emailError}`.slice(0, 500) });

    const warning = supplier.status === "not_cancelled"
      ? `The customer was refunded, but the supplier order was not cancelled. ${supplier.note}`
      : null;
    return {
      ok: true,
      orderId: order.id,
      orderNumber: order.number,
      status,
      refundId: refund.id,
      amountCents: amount,
      totalRefundedCents: totalRefunded,
      currency: order.currency,
      full,
      supplierCancel: supplier,
      warning,
      emailError,
    };
  } finally {
    await deps.store.releaseLock(order.id).catch(() => undefined);
  }
}

import { describe, expect, it } from "vitest";
import { parseRefundAmount, refundOrder, type RefundDeps, type RefundOrderRecord } from "./refund";
import { supplierOrderIds } from "./supplier-cancel";
import { renderRefundNotice } from "../email/templates";

function baseOrder(overrides: Partial<RefundOrderRecord> = {}): RefundOrderRecord {
  return {
    id: "ord_1",
    storeId: "store_1",
    number: 42,
    email: "buyer@example.com",
    status: "paid",
    currency: "USD",
    totalCents: 2499,
    stripeSessionId: "cs_test_1",
    supplierConnector: "printful",
    supplierOrderId: "555",
    supplierError: null,
    refundedCents: 0,
    refundReason: null,
    stripeRefundIds: null,
    supplierCancelStatus: null,
    supplierCancelNote: null,
    store: { name: "Weekly Home Supply", supportEmail: null },
    items: [{ title: "Tee", quantity: 1, priceCents: 2499 }],
    ...overrides,
  };
}

function harness(order: RefundOrderRecord | null, opts: { stripeRefunded?: number; supplier?: "cancelled" | "not_cancelled"; lockFree?: boolean; refundStatus?: string } = {}) {
  let current = order ? { ...order } : null;
  let locked = false;
  const calls = { refunds: [] as { amountCents: number; idempotencyKey: string; paymentIntentId: string }[], cancels: 0, emails: [] as { amountCents: number; full: boolean }[] };
  const deps: RefundDeps = {
    store: {
      async findOrder(storeId, id) {
        if (!current || current.storeId !== storeId) return null;
        return current.id === id || String(current.number) === id ? { ...current } : null;
      },
      async acquireLock() {
        if (opts.lockFree === false || locked) return false;
        locked = true;
        return true;
      },
      async releaseLock() {
        locked = false;
      },
      async update(_id, patch) {
        if (current) current = { ...current, ...patch } as RefundOrderRecord;
      },
    },
    gateway: {
      async paymentIntentForSession() {
        return "pi_1";
      },
      async refundedOnStripe() {
        return opts.stripeRefunded ?? 0;
      },
      async createRefund(input) {
        calls.refunds.push({ amountCents: input.amountCents, idempotencyKey: input.idempotencyKey, paymentIntentId: input.paymentIntentId });
        return { id: `re_${calls.refunds.length}`, status: opts.refundStatus ?? "succeeded" };
      },
    },
    cancelSupplier: async () => {
      calls.cancels += 1;
      return opts.supplier === "not_cancelled"
        ? { status: "not_cancelled", note: "Printful order 555 could not be cancelled: order is in process." }
        : { status: "cancelled", note: "Printful order 555 canceled." };
    },
    sendEmail: async (input) => {
      calls.emails.push({ amountCents: input.amountCents, full: input.full });
    },
    now: () => new Date("2027-01-02T08:00:00Z"),
  };
  return { deps, calls, read: () => current, isLocked: () => locked };
}

describe("refundOrder", () => {
  it("fully refunds, cancels the supplier order, records the refund and emails the customer", async () => {
    const h = harness(baseOrder());
    const result = await refundOrder({ storeId: "store_1", orderId: "ord_1", reason: "Customer changed mind" }, h.deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.status).toBe("refunded");
    expect(result.amountCents).toBe(2499);
    expect(result.warning).toBeNull();
    expect(h.calls.refunds).toEqual([{ amountCents: 2499, idempotencyKey: "refund/ord_1/0/2499", paymentIntentId: "pi_1" }]);
    expect(h.calls.cancels).toBe(1);
    expect(h.calls.emails).toEqual([{ amountCents: 2499, full: true }]);
    const saved = h.read()!;
    expect(saved.status).toBe("refunded");
    expect(saved.refundedCents).toBe(2499);
    expect(saved.refundReason).toBe("Customer changed mind");
    expect(saved.stripeRefundIds).toBe("re_1");
    expect(saved.supplierCancelStatus).toBe("cancelled");
    expect(h.isLocked()).toBe(false);
  });

  it("prevents a second full refund", async () => {
    const h = harness(baseOrder());
    await refundOrder({ storeId: "store_1", orderId: "ord_1" }, h.deps);
    const again = await refundOrder({ storeId: "store_1", orderId: "ord_1" }, h.deps);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toContain("already been fully refunded");
    expect(h.calls.refunds).toHaveLength(1);
  });

  it("refuses when another refund holds the lock", async () => {
    const h = harness(baseOrder(), { lockFree: false });
    const result = await refundOrder({ storeId: "store_1", orderId: "ord_1" }, h.deps);
    expect(result.ok).toBe(false);
    expect(h.calls.refunds).toHaveLength(0);
  });

  it("refuses when Stripe already shows a refund the shop did not record", async () => {
    const h = harness(baseOrder(), { stripeRefunded: 2499 });
    const result = await refundOrder({ storeId: "store_1", orderId: "ord_1" }, h.deps);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Stripe shows");
    expect(h.calls.refunds).toHaveLength(0);
  });

  it("still refunds when the supplier order cannot be cancelled, and warns", async () => {
    const h = harness(baseOrder(), { supplier: "not_cancelled" });
    const result = await refundOrder({ storeId: "store_1", orderId: "ord_1" }, h.deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warning).toContain("supplier order was not cancelled");
    expect(h.read()!.supplierCancelStatus).toBe("not_cancelled");
    expect(h.read()!.supplierCancelNote).toContain("in process");
    expect(h.read()!.status).toBe("refunded");
  });

  it("supports partial refunds and leaves the supplier order alone", async () => {
    const h = harness(baseOrder());
    const first = await refundOrder({ storeId: "store_1", orderId: "ord_1", amountCents: 500 }, h.deps);
    expect(first.ok && first.status).toBe("partially_refunded");
    expect(h.calls.cancels).toBe(0);
    expect(h.read()!.refundedCents).toBe(500);
    const tooMuch = await refundOrder({ storeId: "store_1", orderId: "ord_1", amountCents: 2000 }, h.deps);
    expect(tooMuch.ok).toBe(false);
    const rest = await refundOrder({ storeId: "store_1", orderId: "ord_1" }, h.deps);
    expect(rest.ok && rest.status).toBe("refunded");
    expect(h.calls.refunds.map((r) => r.amountCents)).toEqual([500, 1999]);
    expect(h.calls.refunds[1].idempotencyKey).toBe("refund/ord_1/500/1999");
    expect(h.calls.cancels).toBe(1);
    expect(h.read()!.stripeRefundIds).toBe("re_1,re_2");
  });

  it("rejects unpaid orders, missing orders and other stores", async () => {
    const pending = harness(baseOrder({ status: "pending" }));
    expect((await refundOrder({ storeId: "store_1", orderId: "ord_1" }, pending.deps)).ok).toBe(false);
    const h = harness(baseOrder());
    expect((await refundOrder({ storeId: "store_2", orderId: "ord_1" }, h.deps)).ok).toBe(false);
    expect((await refundOrder({ storeId: "store_1", orderId: "nope" }, h.deps)).ok).toBe(false);
    expect(h.calls.refunds).toHaveLength(0);
  });

  it("finds an order by its number and rejects bad amounts", async () => {
    const h = harness(baseOrder());
    expect((await refundOrder({ storeId: "store_1", orderId: "42", amountCents: 0 }, h.deps)).ok).toBe(false);
    expect((await refundOrder({ storeId: "store_1", orderId: "42", amountCents: 2500 }, h.deps)).ok).toBe(false);
    const ok = await refundOrder({ storeId: "store_1", orderId: "42", amountCents: 100 }, h.deps);
    expect(ok.ok).toBe(true);
  });

  it("does not record a refund Stripe reports as failed", async () => {
    const h = harness(baseOrder(), { refundStatus: "failed" });
    const result = await refundOrder({ storeId: "store_1", orderId: "ord_1" }, h.deps);
    expect(result.ok).toBe(false);
    expect(h.read()!.status).toBe("paid");
  });
});

describe("helpers", () => {
  it("parses admin amounts", () => {
    expect(parseRefundAmount("")).toEqual({ ok: true, amountCents: null });
    expect(parseRefundAmount("$12.50")).toEqual({ ok: true, amountCents: 1250 });
    expect(parseRefundAmount("abc").ok).toBe(false);
    expect(parseRefundAmount("1.234").ok).toBe(false);
  });

  it("collects split CJ order ids", () => {
    expect(supplierOrderIds({ supplierOrderId: "a1", supplierError: "Split into 2 CJ orders (one per warehouse): a1, b2" })).toEqual(["a1", "b2"]);
    expect(supplierOrderIds({ supplierOrderId: "x", supplierError: null })).toEqual(["x"]);
  });

  it("renders an honest refund email", () => {
    const full = renderRefundNotice({ storeName: "Shop", orderNumber: 7, currency: "USD", amountCents: 2499, totalRefundedCents: 2499, orderTotalCents: 2499, full: true, reason: "<b>late</b>" });
    expect(full.subject).toBe("Order 7 cancelled and refunded");
    expect(full.text).toContain("$24.99");
    expect(full.html).toContain("&lt;b&gt;late&lt;/b&gt;");
    const partial = renderRefundNotice({ storeName: "Shop", orderNumber: 7, currency: "USD", amountCents: 500, totalRefundedCents: 500, orderTotalCents: 2499, full: false });
    expect(partial.subject).toBe("Partial refund for order 7");
    expect(partial.text).toContain("$5.00 of the $24.99");
  });
});

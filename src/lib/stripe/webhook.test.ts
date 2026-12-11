import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { buildCheckoutSessionParams, newIntegrationIdentifier } from "./session";
import type { FulfillmentDeps, OrderSnapshot } from "./fulfill";
import { handleStripeWebhook } from "./webhook";

const stripe = new Stripe("sk_test_123");
const secret = "whsec_test_secret";

function signed(event: Record<string, unknown>): { rawBody: string; signature: string } {
  const rawBody = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload: rawBody, secret });
  return { rawBody, signature };
}

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: "cs_test_1",
    object: "checkout.session",
    payment_status: "paid",
    client_reference_id: "order_1",
    metadata: { orderId: "order_1", storeId: "store_1" },
    amount_total: 3895,
    currency: "usd",
    customer_details: {
      email: "ada@example.com",
      name: "Ada",
      phone: "+15555550123",
      address: { line1: "1 Main", city: "Austin", state: "TX", postal_code: "78701", country: "US" },
    },
    ...overrides,
  };
}

function event(type: string, object: Record<string, unknown>) {
  return {
    id: `evt_${type}`,
    object: "event",
    api_version: "2026-11-18.endive",
    created: 1_700_000_000,
    type,
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    data: { object },
  };
}

function deps(order: OrderSnapshot | null = { id: "order_1", status: "pending", totalCents: 3895 }) {
  const calls: string[] = [];
  let current = order ? { ...order } : null;
  const api: FulfillmentDeps = {
    async findOrder(id) {
      return current && current.id === id ? current : null;
    },
    async commitPaidOrder() {
      calls.push("commit");
      if (!current) throw new Error("missing");
      if (current.status === "paid") return { already: true };
      current = { ...current, status: "paid" };
      return { already: false };
    },
    async sendConfirmation() {
      calls.push("email");
    },
    async pushToSupplier() {
      calls.push("supplier");
    },
    async recordFollowUpError(_id, message) {
      calls.push(`error:${message}`);
    },
    async markFailed() {
      calls.push("fail");
      if (current) current = { ...current, status: "failed" };
    },
  };
  return { api, calls, read: () => current };
}

describe("Stripe webhook", () => {
  it("rejects a missing or invalid signature", async () => {
    const body = signed(event("checkout.session.completed", session()));
    const bad = await handleStripeWebhook({
      rawBody: body.rawBody,
      signature: "t=1,v1=nope",
      secret,
      stripe,
      deps: deps().api,
    });
    expect(bad.status).toBe(400);
    const missing = await handleStripeWebhook({
      rawBody: body.rawBody,
      signature: null,
      secret,
      stripe,
      deps: deps().api,
    });
    expect(missing.status).toBe(400);
  });

  it("does not fulfill an unpaid completed session", async () => {
    const pack = deps();
    const body = signed(event("checkout.session.completed", session({ payment_status: "unpaid" })));
    const result = await handleStripeWebhook({ ...body, secret, stripe, deps: pack.api });
    expect(result.status).toBe(200);
    expect(result.body).toContain("unpaid");
    expect(pack.calls).toEqual([]);
  });

  it("fulfills a paid session once, including the async success event", async () => {
    const pack = deps();
    const completed = signed(event("checkout.session.completed", session()));
    const first = await handleStripeWebhook({ ...completed, secret, stripe, deps: pack.api });
    expect(first.body).toContain("fulfilled");
    expect(pack.calls).toEqual(["commit", "email", "supplier"]);
    const again = signed(event("checkout.session.async_payment_succeeded", session()));
    const second = await handleStripeWebhook({ ...again, secret, stripe, deps: pack.api });
    expect(second.body).toContain("already");
    expect(pack.calls.filter((call) => call === "commit")).toHaveLength(2);
    expect(pack.calls.filter((call) => call === "email")).toHaveLength(1);
  });

  it("records a follow-up failure without asking Stripe to retry a paid order", async () => {
    const pack = deps();
    pack.api.sendConfirmation = async () => {
      throw new Error("mailbox full");
    };
    const body = signed(event("checkout.session.completed", session()));
    const result = await handleStripeWebhook({ ...body, secret, stripe, deps: pack.api });
    expect(result.status).toBe(200);
    expect(pack.calls).toContain("error:confirmation: mailbox full");
    expect(pack.read()?.status).toBe("paid");
  });

  it("marks an async payment failure and ignores unknown orders", async () => {
    const pack = deps();
    const body = signed(event("checkout.session.async_payment_failed", session({ payment_status: "unpaid" })));
    const result = await handleStripeWebhook({ ...body, secret, stripe, deps: pack.api });
    expect(result.body).toContain("failed");
    expect(pack.read()?.status).toBe("failed");
    const unknown = deps(null);
    const missing = signed(event("checkout.session.completed", session()));
    const response = await handleStripeWebhook({ ...missing, secret, stripe, deps: unknown.api });
    expect(response.body).toContain("unknown");
  });
});

describe("Checkout Session params", () => {
  it("uses dynamic payment methods, a tagged integration id, and hosted Checkout", () => {
    const params = buildCheckoutSessionParams({
      orderId: "order_1",
      storeId: "store_1",
      currency: "USD",
      customerEmail: "ada@example.com",
      lines: [{ name: "Dripper", sku: "DRIP", unitAmountCents: 3200, quantity: 1 }],
      shippingCents: 695,
      allowedCountries: ["US", "CA"],
      successUrl: "https://shop.example/orders/order_1",
      cancelUrl: "https://shop.example/cart",
      includeImages: false,
      integrationIdentifier: newIntegrationIdentifier(Buffer.from([0, 1, 2, 3, 4, 5, 6, 7])),
    });
    expect(params.mode).toBe("payment");
    expect(params).not.toHaveProperty("payment_method_types");
    expect(params.client_reference_id).toBe("order_1");
    expect((params as { integration_identifier?: string }).integration_identifier).toMatch(
      /^sellingmachine_checkout_[a-z]{8}$/,
    );
    expect(params.shipping_options?.[0]?.shipping_rate_data?.fixed_amount?.amount).toBe(695);
  });
});

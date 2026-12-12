import type Stripe from "stripe";
import { failPaidSession, fulfillPaidSession, sessionFromStripe, type FulfillmentDeps } from "./fulfill";

import { handleExpiredCheckout, type ExpiredSession } from "../orders/abandoned";

export async function handleStripeWebhook(input: {
  rawBody: string;
  signature: string | null;
  secret: string;
  stripe: Stripe;
  deps: FulfillmentDeps;
}): Promise<{ status: number; body: string }> {
  if (!input.secret) return { status: 500, body: "Webhook secret is not configured." };
  if (!input.signature) return { status: 400, body: "Missing Stripe signature." };
  let event: Stripe.Event;
  try {
    event = input.stripe.webhooks.constructEvent(input.rawBody, input.signature, input.secret);
  } catch {
    return { status: 400, body: "Invalid Stripe signature." };
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const result = await fulfillPaidSession(sessionFromStripe(event.data.object as Stripe.Checkout.Session), input.deps);
    return { status: 200, body: JSON.stringify(result) };
  }
  if (event.type === "checkout.session.async_payment_failed") {
    const result = await failPaidSession(sessionFromStripe(event.data.object as Stripe.Checkout.Session), input.deps);
    return { status: 200, body: JSON.stringify(result) };
  }
  if (event.type === "checkout.session.expired") {
    const result = await handleExpiredCheckout(event.data.object as ExpiredSession);
    return { status: 200, body: JSON.stringify(result) };
  }
  return { status: 200, body: JSON.stringify({ outcome: "ignored", reason: event.type }) };
}

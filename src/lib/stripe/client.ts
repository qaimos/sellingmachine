import Stripe from "stripe";

let client: Stripe | null = null;

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  if (!client) {
    client = new Stripe(key, {
      apiVersion: "2026-11-18.endive",
      appInfo: { name: "SellingMachine", version: "0.1.0" },
    });
  }
  return client;
}

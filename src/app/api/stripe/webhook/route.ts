import { headers } from "next/headers";
import { prismaFulfillment } from "@/lib/orders/commit";
import { getStripe } from "@/lib/stripe/client";
import { handleStripeWebhook } from "@/lib/stripe/webhook";
import { requestOrigin } from "@/lib/host";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const headerList = await headers();
  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return new Response("Stripe is not configured.", { status: 500 });
  }
  const result = await handleStripeWebhook({
    rawBody,
    signature: request.headers.get("stripe-signature"),
    secret: process.env.STRIPE_WEBHOOK_SECRET || "",
    stripe,
    deps: prismaFulfillment(requestOrigin(headerList)),
  });
  return new Response(result.body, { status: result.status });
}

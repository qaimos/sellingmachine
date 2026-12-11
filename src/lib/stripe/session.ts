import { randomBytes } from "node:crypto";
import type Stripe from "stripe";

export function newIntegrationIdentifier(bytes: Buffer = randomBytes(8)): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  let suffix = "";
  for (let index = 0; index < 8; index += 1) {
    suffix += alphabet[(bytes[index] ?? 0) % 26];
  }
  return `sellingmachine_checkout_${suffix}`;
}

export type CheckoutLine = {
  name: string;
  sku: string;
  unitAmountCents: number;
  quantity: number;
  imageUrl?: string;
};

export function buildCheckoutSessionParams(input: {
  orderId: string;
  storeId: string;
  currency: string;
  customerEmail?: string;
  lines: CheckoutLine[];
  shippingCents: number;
  allowedCountries: string[];
  successUrl: string;
  cancelUrl: string;
  includeImages: boolean;
  integrationIdentifier?: string;
}): Stripe.Checkout.SessionCreateParams {
  const currency = input.currency.toLowerCase();
  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    client_reference_id: input.orderId,
    customer_email: input.customerEmail,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    metadata: {
      orderId: input.orderId,
      storeId: input.storeId,
    },
    phone_number_collection: { enabled: true },
    shipping_address_collection: {
      allowed_countries: input.allowedCountries as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
    },
    shipping_options: [
      {
        shipping_rate_data: {
          type: "fixed_amount",
          display_name: input.shippingCents === 0 ? "Free shipping" : "Standard shipping",
          fixed_amount: { amount: input.shippingCents, currency },
        },
      },
    ],
    line_items: input.lines.map((line) => ({
      quantity: line.quantity,
      price_data: {
        currency,
        unit_amount: line.unitAmountCents,
        product_data: {
          name: line.name,
          description: line.sku,
          ...(input.includeImages && line.imageUrl ? { images: [line.imageUrl] } : {}),
        },
      },
    })),
  };
  return Object.assign(params, {
    integration_identifier: input.integrationIdentifier ?? newIntegrationIdentifier(),
  });
}

# Architecture

SellingMachine is one Next.js app and two small packages. The app owns the database. The packages never do.

```
browser / shopping agent / MCP client
        │
        ▼
Next.js (App Router) ── Prisma ── Postgres
        │
        ├── Stripe Checkout + webhook
        ├── Resend (order and tracking mail)
        ├── CJ Dropshipping API 2.0, or the example connector
        ├── Google Merchant feed, optional Content API push
        └── OpenRouter-compatible chat completions
```

## Stores

`Store` rows hold the domain, aliases, currency (USD in v1), shipping, policies, colours, fee settings, and guardrail flags. `src/lib/host.ts` matches the `Host` header. `localhost` and `127.0.0.1` are how the demo store is reached. A second store is a second row; the admin store switcher is a cookie and does not change what the public host serves.

## Catalog and SEO

Products, variants, images, and collections live in Postgres. A product is on the storefront and in the feed only when its status is `active` and, if the out-of-stock guardrail is on, at least one variant has stock. Product routes set the document title and description from `seoTitle` and `seoDescription`. `app/sitemap.ts`, `app/robots.ts`, JSON-LD on the product page, and `opengraph-image.tsx` are the SEO surface. Feed builders in `src/lib/feed/google.ts` are pure functions with no database, which is what the tests call.

## Money

`src/lib/profit.ts` is the only implementation of

`(price + customer shipping) × (1 − payment fee %) − fixed fee − supplier landed cost`

Fees are basis points (290 = 2.90%) plus a fixed cent amount, both stored on the store. Supplier landed cost is the variant's `costCents`. The CJ importer sets that to the CJ variant price plus the cheapest freight quote for one unit. Customer shipping is the store's flat rate, or zero once the merchandise subtotal reaches the threshold.

`src/lib/guardrails.ts` decides whether a price is rejected, queued, or applied. The admin password UI is treated as the store owner: it may change a price that clears the floor. An MCP key with scope `admin` queues the change. Scope `owner` may apply it. Neither may price under the floor while that flag is on. Discount fields are rejected while `blockAutomaticDiscounts` is on, and v1 has no discount engine either way. Ad-spend figures are stored as suggestions. Approving one does not call an ads API.

## Payments

`startCheckout` writes a pending order, then creates a Stripe Checkout Session with `price_data` line items, a fixed shipping rate, and `integration_identifier`. It does not pass `payment_method_types`. Stripe Tax is off; tax is on the roadmap, and enabling it without a registration would collect nothing.

The success page only reads the order. `src/lib/stripe/webhook.ts` verifies the signature and fulfills on `checkout.session.completed` and `checkout.session.async_payment_succeeded` when payment is not `unpaid`. The database update that marks the order paid and decrements stock is one transaction and is idempotent. Email and the supplier push run after that. If they fail, the webhook still returns 200 so Stripe does not replay a paid order; the tracking cron retries supplier pushes that never received an id.

## Suppliers

`SupplierConnector` in `src/lib/suppliers/types.ts` is the plug-in: `importProduct`, `syncStock`, `syncCost`, `pushOrder`, `pullTracking`. Register a new one in `registry.ts`. CJ uses API 2.0, caches the access token, and spaces calls (the documented rate is about one per second). Orders are created with `payType` 3 unless `CJ_PAY_TYPE` says otherwise, so a test import does not spend CJ balance. The example connector returns a fixed mug and, unless you opt in, no tracking number.

## The loop

`/api/cron/improve` loads products and supplier candidates, calls `planImprovements`, and inserts suggestions. It hides a product when the plan says `autoHide` and the guardrail is on. It does not change prices. `/api/cron/tracking` reads tracking numbers and sends the shipping email. Both require `Authorization: Bearer $CRON_SECRET`. Vercel Cron is declared in `vercel.json` as two daily jobs so a Hobby plan can run them.

## Email

Order confirmation and shipping mail are HTML plus text, with `lang` and `dir`, one `h1`, and a real reply-to when `EMAIL_REPLY_TO` is set. Resend idempotency keys are `order-confirmation/{orderId}` and `shipping-update/{orderId}/{trackingNumber}`. If `RESEND_API_KEY` or `EMAIL_FROM` is missing, the send is skipped and the order still exists.

## Quick setup

`/admin/quick-setup` is an admin-only wizard. It checks an OpenRouter, OpenAI, or Anthropic key with a models request, encrypts it (AES-256-GCM, `SECRET_ENCRYPTION_KEY` or `ADMIN_PASSWORD`), and stores the ciphertext on a new store's `quick-setup` module row. The plaintext is not returned to the browser or written to the log. Generation writes draft products (`status: draft`, price `0`, `supplierConnector: quick-setup`) and starter policies. Drafts are excluded by `isVisible` and `visibleFeedItems`, and publishing a zero price is rejected. The wizard refuses `weekly-home-supply`, `softly-home`, `kiln`, and the live domains `weeklyhomesupply.com` and `shopsoftlyhome.com`. A host that already belongs to a store gets a preview at `/shops/[slug]` instead of a new domain binding. `/setup` is unchanged and still writes `.env.local` on a local dev server only.

## AI copy

`generateProductCopy` calls an OpenAI-compatible `/chat/completions` endpoint (`AI_BASE_URL`, default OpenRouter). The system prompt forbids claims the catalog cannot prove. `screenCopy` rejects the result if it still contains them, and retries once. The template in `templateCopy` is the fallback when there is no key, and it goes through the same screen.

## MCP and the public catalog

`/api/mcp` is a stateless streamable HTTP endpoint. The bearer token is checked on every request, which is what works on serverless. Tool implementations live in `src/lib/mcp/tools.ts` and are unit-tested with a fake store. `configure_store` (alias `setup_store`) writes the store profile and starter policies in one call. `launch_checklist` reports which keys are set and the Google feed URL, without returning secret values. `packages/sellingmachine-mcp` forwards stdin JSON-RPC to that URL, so every new tool shows up in the stdio package without a second implementation.

`/llms.txt`, `/api/catalog`, and `/api/checkout-link` are public and send `Access-Control-Allow-Origin: *`. Checkout-link uses the same `startCheckout` path as the cart.

## Analytics

`Beacon` posts a page view to `/api/analytics` with the path, referrer, and UTM parameters. Add-to-cart, checkout, and sale are written on the server. Admin → Analytics reads `AnalyticsEvent` and `ProductMetric`. An optional `G-` tag is loaded only when the id matches a safe pattern.

## What is deliberately thin

- No tax calculation.
- No discount codes.
- No Google Ads, TikTok, or Pinterest clients.
- No abandoned-cart mail.
- No Shopify import.
- The example supplier does not represent a real warehouse.
- Google Content API push is implemented, and it no-ops with a clear error until the service account env vars are set.

# Quick setup

Quick setup takes a new SellingMachine shop from a signed-in admin to a browsable draft in a few screens. It does not replace the MCP tools, and it does not rewrite a shop that already exists.

## Flow

1. Sign in at `/admin` with `ADMIN_PASSWORD`.
2. Open `/admin/quick-setup`.
3. Pick OpenRouter, OpenAI, or Anthropic and paste your API key. The server calls that provider's models endpoint. A rejected key is not stored. A valid key is encrypted and saved. The admin only sees that a key is configured.
4. Describe the shop, optionally name it, pick a country and currency, and pick a look. The look can be one of the four classic colour looks (Linen, Grove, Ink, Night market) or one of the six storefront designs (Atelier, Harbor, Orchard, Gallery, Bloom, Studio), which also set the fonts and corner styling. See [Storefront designs](../README.md#storefront-designs).
5. Generate. You land on the draft storefront with a short checklist: real products and prices, Stripe, and a domain.

Regenerate runs the questions again and replaces only the sample drafts. Start over clears the draft copy and the sample products and keeps the saved key. The key itself is replaced only by pasting a new one.

## What gets written

The wizard creates a new store. It then writes:

- name, tagline, currency, ship-to country, theme colors, and starter policies
- two or three categories
- about four sample products

Sample products are `draft`, price `0`, stock `0`, and `supplierConnector` `quick-setup`. They use a generated placeholder image at `/media/placeholder/[slug]`. They do not include reviews, ratings, or sales figures. Copy is screened with the same claim rules as the rest of the catalog, plus a sales-claim check. A sample that fails the screen is dropped. If the shop copy fails, nothing is saved and you can try again.

Drafts are not in the public catalog, the Google feed, or checkout. The product editor will not switch one to `active` while its price is still zero. Set a price, then publish, when the product is real.

Policies are labeled as starter drafts. The shipping rate is left at zero until you set it in Admin → Settings.

## Where the shop is shown

If the current host does not already belong to a store, the new shop is bound to that host and `/` shows it.

If the host already belongs to a store, including the Kiln & Co. demo on localhost and the live shops, the draft stays on `/shops/[slug]`. The existing storefront is not changed.

These stores are never written, even if a module row claims they came from Quick setup:

- slug `weekly-home-supply`, `softly-home`, or `kiln`
- domain or alias `weeklyhomesupply.com` or `shopsoftlyhome.com`, including `www`

A shop Quick setup created is also left alone once it has an order or a product Quick setup did not create.

## Keys

`/api/quick-setup` requires the admin session. An anonymous request gets 401 and writes nothing.

The key is encrypted with AES-256-GCM. The encryption secret is `SECRET_ENCRYPTION_KEY`, or `ADMIN_PASSWORD` when that is blank. Set `SECRET_ENCRYPTION_KEY` in production and keep it stable. Changing it means the saved key cannot be read, and the admin pastes it again. The ciphertext lives in `StoreModule.configJson` for module id `quick-setup`. Responses and logs do not include the key or the ciphertext.

`AI_API_KEY` is a different setting. It is still the optional key for MCP `generate_seo_copy`. Quick setup does not read it or write it.

`QUICK_SETUP_AI_MOCK=1` drafts a sample shop without calling a provider. It works only when `NODE_ENV` is not `production` and `VERCEL` is unset. Leave it blank in production.

## Local env form

`/setup` and `POST /api/setup` still write `.env.local` and still refuse to run unless `NODE_ENV` is `development` and `VERCEL` is unset. Use Quick setup for a hosted shop.

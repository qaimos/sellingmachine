# SellingMachine — The free, open-source Shopify alternative your AI runs

Built by [qaimos.co.uk](https://qaimos.co.uk)

**This is not dropshipping. This is Dropshipping 2.0.**

Connect your AI. Tell it the niche. Wake up to a store with products, SEO, and a Google Shopping feed. Zero monthly fees.

## Why SellingMachine vs everything else

"Free" store builders still send a monthly bill. Open-source frameworks still leave the shop, the feed, and the supplier to you. SellingMachine is MIT open source and **$0/month**. You pay your domain, Stripe's per-sale fee, and hosting if you outgrow Vercel's free tier.

| | Monthly bill | MCP, storefront, dropshipping |
| --- | --- | --- |
| **SellingMachine** | **$0/month.** MIT open source. Domain, Stripe's per-sale fee, and hosting only if you outgrow Vercel's free tier. | 15 read/write owner MCP tools, self-hosted, with a storefront in the repo. CJ dropshipping, a Google Shopping feed, and a daily profit loop. |
| **"Free" AI dropshipping builders** (AutoDS, BuildYourStore, Storebuild.ai / Zendrop) | Not free. AutoDS from $19.90/mo + $9.90/mo auto-ordering. They still lock you into Shopify at $39/mo, plus supplier fees: about $59 to $88/mo total. | A Shopify app stack. |
| **Medusa** | Open-source framework for dev teams. Medusa MCP is read-only and Cloud-only ($29 to $299/mo). | No built-in storefront or dropshipping. |
| **Clyro** | Closed source. $29/mo + 0.6% per sale. | AI store builder over MCP. No CJ dropshipping, Google Shopping feed, or daily profit loop. |
| **Your Next Store** | Open-source Next.js + Stripe frontend. Managed backend starts at $30/mo. | No owner MCP or dropshipping. |

**Two-sided AI, with guardrails.** Your AI runs the store via MCP (`configure_store`, `import_cj_product`, `generate_seo_copy`, `launch_checklist`, and the other owner tools). AI shopping agents discover and buy via `/llms.txt`, `/api/catalog`, and `/api/checkout-link`. The daily profit loop hides out-of-stock products from the shop and the feed. It will not change a price or an ad budget without approval, and it will not create a discount.

## Old dropshipping vs Dropshipping 2.0

| | Old dropshipping | Dropshipping 2.0 |
| --- | --- | --- |
| The bill | Shopify at $39/mo, then supplier apps. AutoDS-style stacks land at about $59 to $88/mo. | $0 from SellingMachine. You pay your domain, Stripe's per-sale fee, and hosting if you outgrow Vercel's free tier |
| Finding products | You hunt listings by hand, nights and weekends | Your AI hunts supplier candidates that clear your profit floor. You approve before anything goes live |
| SEO | A thin theme and a prayer | Free SEO in the box: meta, sitemap, robots, JSON-LD, AI copy, and a Google Shopping feed |
| The hope | Launch, refresh the dashboard, pray for a sale | The daily loop watches views, carts, and sales, and proposes the next move. You still approve prices and spend |
| Who runs it | You, plus five browser tabs | MCP-native. Your AI runs the shop. Other AIs can shop it |

You pay your domain, Stripe's fee on each sale, and hosting only if the Vercel free tier is no longer enough. CJ, Resend, Google, and your model provider bill you on their own when you switch them on. "Free SEO" means those features ship in this repo. It does not mean a search engine will rank you.

Shopify is a trademark of Shopify Inc. This project is not affiliated with, endorsed by, or sponsored by Shopify Inc.

## Quick setup in 2 minutes

Sign in to the admin, open **Quick setup** (`/admin/quick-setup`), and:

1. **Connect a model.** Pick OpenRouter (or OpenAI or Anthropic) and paste your own API key. SellingMachine checks it with a models request, then stores it encrypted. The key is never shown again and is not written to the log.
2. **Answer four questions.** What you sell, an optional shop name, the country and currency, and a look.
3. **Open the draft.** You land on a browsable shop with starter copy, draft policies, and a handful of sample products. Samples are marked **Draft**, have no price, and stay out of checkout and the product feed until you set a price and publish them.

Regenerate or start over from the same screen. Everything it wrote is editable in Admin. Quick setup only creates a new shop. It will not change Weekly Home Supply, Softly Home, or the Kiln & Co. demo. On a host that already has a shop, the draft opens on a preview address (`/shops/your-slug`) so the existing storefront stays as it is.

The local env form at `/setup` is still localhost-only. Quick setup is the production path, and it requires the admin session. Details: [docs/quick-setup.md](docs/quick-setup.md).

## Storefront designs

Each store starts with its original styling: the three theme colours in **Admin → Settings** (Background, Ink, Accent) plus the built-in layout. You can switch to one of six ready-made designs. Each design sets a colour palette, a heading and body font pairing, and corner styling for cards and buttons:

| Design | Palette | Type | Corners |
| --- | --- | --- | --- |
| **Atelier** | Warm cream, espresso ink, burgundy accent | Fraunces headings, Outfit body | Soft, pill buttons |
| **Harbor** | Cool grey, slate ink, deep teal accent | Space Grotesk headings, DM Sans body | Slightly rounded, squared buttons |
| **Orchard** | Soft sage, forest ink, leaf green accent | Lora headings, DM Sans body | Rounded, pill buttons |
| **Gallery** | Near-white, black ink, monochrome accent | Libre Baskerville headings, Outfit body | Sharp, square buttons |
| **Bloom** | Blush paper, plum ink, rose accent | Fraunces headings, Outfit body | Rounded, pill buttons |
| **Studio** | Warm stone, charcoal ink, burnt orange accent | Space Grotesk headings, DM Sans body | Compact, squared buttons |

- **Admin → Settings → Storefront design** shows a swatch for each design. Choose one and click **Apply design**. Applying a design also sets the store's Background, Ink and Accent colours to that palette. **Store default** returns to the original styling and restores the colours from before a design was applied.
- **Quick setup** offers the same six designs next to the four classic colour looks (Linen, Grove, Ink, Night market). The classic looks still only change colours.
- Existing stores keep their current appearance until an owner picks a design. The choice is saved in the existing module table, so no database migration is needed.
- The "Built by qaimos.co.uk" footer credit shows on every design (unless `SHOW_BUILT_BY=false`).

## Connect AI. Boom, store live.

**1. Deploy.** Click [**Deploy with Vercel**](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fqaimos%2Fsellingmachine&env=DATABASE_URL,STRIPE_SECRET_KEY,STRIPE_WEBHOOK_SECRET,ADMIN_PASSWORD,CRON_SECRET,EMAIL_FROM,RESEND_API_KEY,AI_API_KEY,CJ_API_KEY&project-name=sellingmachine&demo-title=SellingMachine&demo-description=Free%20open-source%20store) from [github.com/qaimos/sellingmachine](https://github.com/qaimos/sellingmachine), or run `npx create-sellingmachine`. Add Postgres and set `ADMIN_PASSWORD` plus `CRON_SECRET`. An empty database seeds the demo shop on first request.

**2. Connect your AI.** Create an owner key in Admin → Settings (`/admin`). Then paste one of these.

Cursor or Claude Desktop, stdio:

```json
{
  "mcpServers": {
    "sellingmachine": {
      "command": "npx",
      "args": ["-y", "sellingmachine-mcp"],
      "env": {
        "SELLINGMACHINE_URL": "https://YOUR_DOMAIN",
        "SELLINGMACHINE_API_KEY": "sm_owner_..."
      }
    }
  }
}
```

Cursor, Claude, or ChatGPT with a remote MCP URL (Streamable HTTP):

```json
{
  "mcpServers": {
    "sellingmachine": {
      "url": "https://YOUR_DOMAIN/api/mcp",
      "headers": { "Authorization": "Bearer sm_owner_..." }
    }
  }
}
```

**3. Tell it what to sell.** Paste the prompt below, or the full version in [AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md). The assistant calls `configure_store`, imports or creates products, writes SEO copy, and checks the Google feed with `launch_checklist`.

> Build my SellingMachine store for [niche]. Call `launch_checklist`, then `configure_store` (name, domain, tagline, USD, shipping, ship-to countries, template policies, one accent colour). Import or create products with real costs. Call `generate_seo_copy` for each. Call `launch_checklist` again and give me the Google feed URL plus any missing env keys. No medical claims, no "best", no fake reviews, no discounts, and no price under cost plus minimum profit.

## What you get on day one

**Zero monthly or app fees.** The software is MIT licensed. Host it. There is nothing to subscribe to here.

**Free SEO built in.** Per-product title and meta description, clean `/products/your-slug` URLs, `sitemap.xml`, `robots.txt`, JSON-LD Product and Offer schema, Open Graph images, and AI SEO copy that refuses unverifiable claims. `/feeds/google.xml` and `/feeds/google.tsv` include id, title, description, link, image, price, availability, brand, gtin or mpn or `identifier_exists`, shipping, and condition. Out-of-stock items stay out of the feed.

**AI-native from both sides.** Owners get 15 MCP tools: `configure_store`, `launch_checklist`, `list_products`, `create_product`, `update_product`, `import_cj_product`, `sync_stock`, `list_orders`, `get_order`, `analytics_summary`, `profit_report`, `list_suggestions`, `approve_suggestion`, `reject_suggestion`, `generate_seo_copy`. Shoppers and shopping agents get `/llms.txt`, `GET /api/catalog`, and `POST /api/checkout-link` (a Stripe Checkout URL). `setup_store` is an alias of `configure_store`.

**Plug-in dropshipping.** CJ Dropshipping API 2.0 is built in: import by product id, sync stock and cost, push a paid order, pull tracking into the order and a Resend email. The default does not spend your CJ balance. The same interface is how AutoDS, Zendrop, and Printful get added later. An example connector ships in the repo so you can try the shape with no API key.

**A daily loop with guardrails.** The cron watches views, carts, checkouts, and sales. Profit on a sale is `(price + customer shipping) × (1 − payment fee) − fixed fee − supplier landed cost`. It can propose a supplier candidate, a copy test, or retiring a product that never sells. It will not sell below cost plus your minimum profit, will not change a price or an ad budget without approval, will not create a discount, and it hides out-of-stock items from the shop and the feed.

## Run it locally

```bash
cp .env.example .env
docker compose up -d
npm install
npm run db:push
npm run db:seed
npm run dev
```

The demo shop is http://localhost:3000. Admin is http://localhost:3000/admin. After you sign in, Quick setup is http://localhost:3000/admin/quick-setup. http://localhost:3000/setup writes `.env.local` on your machine only.

`npx prisma migrate deploy` applies the committed migration on an empty production database. Every key is listed in [.env.example](.env.example). Nothing in this repo is a live secret. Point Stripe at `https://YOUR_DOMAIN/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and `checkout.session.async_payment_failed`. Prefer a restricted Stripe key (`rk_`) with Checkout Sessions write access.

`npm test` and `npm run build` are the checks that matter.

## Supplier connectors

SellingMachine ships with CJ Dropshipping plus four additional free-to-connect supplier modules (all off by default). Configure credentials either per store under **Admin → Modules** (secrets are stored masked and never echoed back) or via environment variables in [`.env.example`](.env.example). Every connector calculates landed cost (item cost + shipping quote) so SellingMachine's profit-floor guardrails apply automatically.

- **AliExpress Dropshipping** (`supplier-aliexpress`) — Free once AliExpress approves your **Drop Shipping** app on the [AliExpress Open Platform](https://open.aliexpress.com). Request Dropshipping / Order API permissions during app audit, then enter your App Key, App Secret, and OAuth Access/Refresh tokens (or set `ALIEXPRESS_APP_KEY`, `ALIEXPRESS_APP_SECRET`, `ALIEXPRESS_ACCESS_TOKEN`, `ALIEXPRESS_REFRESH_TOKEN`). Requests use HMAC-SHA256 signing against `https://api-sg.aliexpress.com/sync`.
- **Printful (Print-on-Demand)** (`supplier-printful`) — Free with no monthly fee; pay only per fulfilled order. Create a Private Token in the [Printful Developer Portal](https://developers.printful.com/), enable **Printful** in Admin → Modules (or set `PRINTFUL_API_TOKEN` and optional `PRINTFUL_STORE_ID`), and attach a `printFileUrl` on each POD product or variant. Orders default to draft unless `autoConfirm` is enabled.
- **Printify (Print-on-Demand)** (`supplier-printify`) — Free for up to 5 stores. Generate a Personal Access Token under **Account → Connections** in Printify and note your Shop ID, then enable **Printify** in Admin → Modules (or set `PRINTIFY_API_TOKEN` and `PRINTIFY_SHOP_ID`). Import catalog blueprints as `blueprintId` or `blueprintId:printProviderId` (and set `printFileUrl`), or import existing shop products as `shop:productId`.
- **Gelato (Print-on-Demand)** (`supplier-gelato`) — Free to connect; pay only per order with global local fulfillment. Create an API key in the [Gelato Dashboard](https://dashboard.gelato.com/developer), enable **Gelato** in Admin → Modules (or set `GELATO_API_KEY`), import by `productUid`, and attach a `printFileUrl`. Orders default to `draft` until you switch `orderType` to `order`.

## Selling T-shirts

**Admin → T-shirt studio** (`/admin/studio`) turns a print-on-demand blank into a T-shirt listing:

1. Pick the store and a supplier. Only enabled **Printful**, **Printify** and **Gelato** modules are offered; enable one and add its key in **Admin → Modules** first.
2. Pick a blank T-shirt from that supplier's catalog. Search by name or model; popular blanks such as Bella+Canvas 3001 and Gildan 64000 are listed first when the supplier catalog has them.
3. Choose a design from the gallery of 12 prebuilt designs, or paste a public `https://` URL to your own PNG. Each prebuilt design ships as a print-ready transparent 4500×5400 PNG in a light-ink version (for dark shirts) and a dark-ink version (for light shirts), generated from the SVG sources in `public/studio/designs/` by `node scripts/make-studio-designs.mjs`. A PNG picked from your computer is shown in the preview only, because SellingMachine has no upload storage; host it and paste its URL to publish it.
4. Choose front or back print, and the colours and sizes to sell. The artwork version is picked automatically from each shirt colour (light ink on dark shirts, dark ink on light shirts) and can be overridden.
5. Check the live preview (design over a tee silhouette in the shirt colour), or click **Get supplier mockup** for Printful or Printify mockups.
6. Review supplier cost, shipping estimate, profit floor and suggested price for every variant. You can edit prices, but never below the store's profit floor.
7. Publish as a draft or an active product. The product stores the supplier, blank id, variant ids, print file and placement, costs and images.

AI agents can do the same with the MCP tool `create_pod_tshirt` (supplier, blankId, `designId` or `designUrl`, placement, colours, sizes, optional priceCents, tone and status). Prebuilt design ids: `good-vibes-only`, `stay-wild`, `coffee-first`, `retro-sunset`, `plant-lover`, `adventure-awaits`, `ocean-dreams`, `keep-going`, `night-owl`, `bloom-where-planted`, `weekend-mode`, `less-rush-more-calm`.

Prebuilt designs are served from your shop, so the shop must be publicly reachable over HTTPS for the supplier to download the print file. Paid orders sent to Printful, Printify and Gelato now include the saved print file and placement, and use the supplier keys saved in Admin → Modules.

### T-shirt studio in action

The studio's 12 prebuilt designs are live as Printful-fulfilled graphic tees on Weekly Home Supply, in the [Graphic Tees](https://weeklyhomesupply.com/collections/graphic-tees) collection:

- [Good Vibes Only Graphic Tee](https://weeklyhomesupply.com/products/good-vibes-only-t-shirt)
- [Night Owl Graphic Tee](https://weeklyhomesupply.com/products/night-owl-t-shirt)
- [Stay Wild Mountain Graphic Tee](https://weeklyhomesupply.com/products/stay-wild-t-shirt)

Each tee is a Bella+Canvas 3001 unisex shirt with a front print, sold in White, Athletic Heather, Black and Navy and in sizes S to 2XL. The dark-ink artwork is used on White and Athletic Heather, and the light-ink artwork on Black and Navy. Prices are $24.99 for S to XL and $26.99 for 2XL. The product photos are Printful flat-lay mockups, committed in `public/studio/mockups/`.

[![Graphic Tees collection on Weekly Home Supply](docs/images/graphic-tees-collection.png)](https://weeklyhomesupply.com/collections/graphic-tees)

[![Night Owl Graphic Tee product page](docs/images/graphic-tee-night-owl.png)](https://weeklyhomesupply.com/products/night-owl-t-shirt)

## Community

**Why pay for Shopify when you can own a better shop for free?** SellingMachine is free and MIT-licensed, and you can run it anywhere. There's no monthly platform fee and no platform transaction fee, and you own the code and your data. Your shop, your data, your rules: you're always in control.

- 💬 [GitHub Discussions](https://github.com/qaimos/sellingmachine/discussions): questions, ideas, and shops built with SellingMachine. Start with the [welcome post](https://github.com/qaimos/sellingmachine/discussions/7).
- 🗳️ [Vote for the next features](https://github.com/qaimos/sellingmachine/discussions/8): react 👍 on the feature comments you want built next, or suggest your own idea.
- 💬 Chat with us on Discord: [Free SellingMachine](https://discord.gg/kbs4JVbTAv).
- 𝕏 Follow the build in public on [@SellingMachineX](https://x.com/SellingMachineX).
- 🛠️ Want to contribute? See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

More detail: [ARCHITECTURE.md](ARCHITECTURE.md), [docs/build-in-public.md](docs/build-in-public.md), [ROADMAP.md](ROADMAP.md), [AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md). License: [MIT](LICENSE).

Built by [qaimos.co.uk](https://qaimos.co.uk). To hide the "Built by qaimos.co.uk" credit in the storefront and admin footers, set `SHOW_BUILT_BY=false` in your environment.

# SellingMachine — The Free, Open-Source Shopify Killer

**This is not dropshipping. This is Dropshipping 2.0.**

Connect your AI. Tell it the niche. Wake up to a store with products, SEO, and a Google Shopping feed. Zero monthly fees.

## Old dropshipping vs Dropshipping 2.0

| | Old dropshipping | Dropshipping 2.0 |
| --- | --- | --- |
| The bill | Shopify from $39/month, then apps that often add up to about $100/month for SEO, feeds, and suppliers | $0 from SellingMachine. You pay your domain, Stripe's per-sale fee, and hosting if you outgrow Vercel's free tier |
| Finding products | You hunt listings by hand, nights and weekends | Your AI hunts supplier candidates that clear your profit floor. You approve before anything goes live |
| SEO | A thin theme and a prayer | Free SEO in the box: meta, sitemap, robots, JSON-LD, AI copy, and a Google Shopping feed |
| The hope | Launch, refresh the dashboard, pray for a sale | The daily loop watches views, carts, and sales, and proposes the next move. You still approve prices and spend |
| Who runs it | You, plus five browser tabs | MCP-native. Your AI runs the shop. Other AIs can shop it |

You pay your domain, Stripe's fee on each sale, and hosting only if the Vercel free tier is no longer enough. CJ, Resend, Google, and your model provider bill you on their own when you switch them on. "Free SEO" means those features ship in this repo. It does not mean a search engine will rank you.

Shopify is a trademark of Shopify Inc. This project is not affiliated with, endorsed by, or sponsored by Shopify Inc.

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

## SellingMachine vs Shopify

| | SellingMachine | Shopify |
| --- | --- | --- |
| Monthly plan | $0. Vercel's free tier is enough to start. | A monthly plan. |
| SEO, feeds, dropshipping | In the repo. No app fees. | Usually paid apps. |
| AI / MCP control | 15 owner tools plus a public catalog and checkout link for shopping agents. | Not a built-in MCP store. |
| Code ownership | MIT. Your repo, your database. | Hosted. You rent the shop. |

## Run it locally

```bash
cp .env.example .env
docker compose up -d
npm install
npm run db:push
npm run db:seed
npm run dev
```

The demo shop is http://localhost:3000. Admin is http://localhost:3000/admin. http://localhost:3000/setup writes `.env.local` on your machine only.

`npx prisma migrate deploy` applies the committed migration on an empty production database. Every key is listed in [.env.example](.env.example). Nothing in this repo is a live secret. Point Stripe at `https://YOUR_DOMAIN/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and `checkout.session.async_payment_failed`. Prefer a restricted Stripe key (`rk_`) with Checkout Sessions write access.

`npm test` and `npm run build` are the checks that matter.

More detail: [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md), [AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md). License: [MIT](LICENSE).

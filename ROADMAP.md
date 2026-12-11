# Roadmap

SellingMachine v1 is a self-hosted store: several stores on one deployment, a catalog, Stripe Checkout, one supplier connector, a Google product feed, transactional email, an approval queue, and MCP access. The items below are intentionally not in v1.

## More suppliers

The connector interface already covers import, stock, cost, order push, and tracking. Next connectors to add: AutoDS, Zendrop, and Printful. Each one should be a new file next to `src/lib/suppliers/cj.ts` and a line in the registry. The example connector stays as the stub.

## Google Ads

v1 records ad-spend proposals and will not spend money. A later version can connect a Google Ads account, still only after an owner approves the amount. The approval queue is the gate.

## More shopping feeds

The Google Merchant XML and TSV feeds are the template for TikTok and Pinterest catalogs. Same product attributes, different file shapes, same hide-when-out-of-stock rule.

## Abandoned-cart email

Checkout creates a pending order before Stripe redirects. A later job can email the address on pending orders that never reach `paid`. That mail is marketing-adjacent, so it needs an unsubscribe path that order receipts do not.

## Tax

v1 does not enable Stripe Tax and does not calculate VAT or sales tax. Adding it means Stripe Tax plus registrations in the jurisdictions where the store is obliged to collect. Turning on `automatic_tax` without a registration collects nothing while looking like it does. Do that work in its own change, with the registration check first.

## Shopify import

A one-way import of products, collections, and customers from a Shopify export (CSV or the Admin API the merchant authorizes). Shopify is a trademark of Shopify Inc. This project is not affiliated with Shopify, and the importer must not imply that it is.

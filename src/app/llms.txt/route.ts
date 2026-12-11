import { headers } from "next/headers";
import { requestOrigin } from "@/lib/host";
import { getCurrentStore, visibleProducts } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export async function GET() {
  const store = await getCurrentStore();
  if (!store) return new Response("Store not found\n", { status: 404 });
  const origin = requestOrigin(await headers());
  const products = await visibleProducts(store.id);
  const lines = [
    `# ${store.name}`,
    "",
    `> ${store.tagline}`,
    "",
    "This store is run on SellingMachine. Prices are in USD. Shipping rules are in each product response.",
    "",
    "## Products",
    ...products.map((product) => `- [${product.title}](${origin}/products/${product.slug}): ${product.seoDescription}`),
    "",
    "## Agent endpoints",
    `- [Catalog search](${origin}/api/catalog): GET ?q=`,
    `- [Product JSON](${origin}/api/catalog/stoneware-dripper): GET /api/catalog/{slug}`,
    `- [Checkout link](${origin}/api/checkout-link): POST { "items": [{ "variantId": "...", "quantity": 1 }], "email": "buyer@example.com" }`,
    `- [Google product feed](${origin}/feeds/google.xml)`,
    "",
    "Checkout returns a Stripe Checkout URL. Payment is completed on Stripe. The store records the order from the webhook.",
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

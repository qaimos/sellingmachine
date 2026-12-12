export type Brand = {
  key: "whs" | "softly" | "generic";
  display: "sans" | "serif";
  eyebrow: string;
  headline: string;
  sub: string;
  cta: string;
  trust: { title: string; text: string }[];
  operator: string;
};

const operator = "Operated by QAIMOS LTD (Company No. 17417259), registered in England and Wales.";

export function brandFor(store: { slug: string; shipToCountries?: string } | null): Brand {
  if (store?.slug === "weekly-home-supply") {
    return {
      key: "whs",
      display: "sans",
      eyebrow: "Everyday home & pet essentials",
      headline: "Simple fixes for a cleaner, easier home.",
      sub: "Practical cleaning tools, bathroom and kitchen helpers, and pet essentials at honest prices. Shipped to US addresses with tracking.",
      cta: "Shop all products",
      trust: [
        { title: "Secure checkout", text: "Card payment is handled by Stripe. We never see your card number." },
        { title: "Tracked US shipping", text: "Every order ships with tracking. Free on orders of $25 or more." },
        { title: "Clear returns policy", text: "Damaged, defective or wrong item? Tell us within 7 days and we will replace or refund it." },
      ],
      operator,
    };
  }
  if (store?.slug === "softly-home") {
    return {
      key: "softly",
      display: "serif",
      eyebrow: "Calm, cozy bedding & home textiles",
      headline: "Soft things for slower evenings.",
      sub: "Bedding, throws, robes and slippers chosen for everyday comfort. Delivered to US addresses with tracking.",
      cta: "Shop the collection",
      trust: [
        { title: "Secure checkout", text: "Card payment is handled by Stripe. We never see your card number." },
        { title: "Tracked US shipping", text: "Every order ships with tracking. Free on orders of $35 or more." },
        { title: "Clear returns policy", text: "Damaged, defective or wrong item? Tell us within 7 days and we will replace or refund it." },
      ],
      operator,
    };
  }
  return {
    key: "generic",
    display: "serif",
    eyebrow: "Online store",
    headline: "Shop the collection",
    sub: "",
    cta: "Shop all products",
    trust: [
      { title: "Secure checkout", text: "Payment is handled by Stripe." },
      { title: "Tracked shipping", text: "Orders ship with tracking." },
      { title: "Clear policies", text: "Shipping and returns are written out in full." },
    ],
    operator: "",
  };
}

/** Description text → blocks. Lines starting with "- " become bullet lists. */
export type DescBlock = { type: "p"; text: string } | { type: "ul"; items: string[] };
export function descriptionBlocks(text: string): DescBlock[] {
  const blocks: DescBlock[] = [];
  for (const chunk of text.split(/\n{2,}/)) {
    const lines = chunk.split("\n").map((line) => line.trim()).filter(Boolean);
    let list: string[] = [];
    for (const line of lines) {
      if (line.startsWith("- ")) list.push(line.slice(2));
      else {
        if (list.length) { blocks.push({ type: "ul", items: list }); list = []; }
        blocks.push({ type: "p", text: line });
      }
    }
    if (list.length) blocks.push({ type: "ul", items: list });
  }
  return blocks;
}

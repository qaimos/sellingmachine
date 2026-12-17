import { countryByCode } from "./countries";
import { policyTemplates } from "../mcp/setup";
import type { ShopAnswers } from "./plan";
import { screenShopCopy } from "./screen";

function safeBrief(description: string): string {
  const clean = description.replace(/\s+/g, " ").trim().slice(0, 90);
  if (!clean || !screenShopCopy(clean).ok) return "";
  return clean;
}

function titleCase(value: string): string {
  return value
    .split(" ")
    .filter(Boolean)
    .slice(0, 3)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Local sample shop used when QUICK_SETUP_AI_MOCK=1. It never claims reviews or sales. */
export function mockShopJson(answers: ShopAnswers): string {
  const brief = safeBrief(answers.description);
  const country = countryByCode(answers.country);
  const name = answers.name.trim() || (brief ? titleCase(brief) : "") || "Harbor & Co.";
  const place = country?.name ?? "your country";
  const templates = policyTemplates(name);
  const described = brief.replace(/[.!?]+$/, "");
  const sample = (title: string, category: string) => ({
    title,
    description: described
      ? `An example for ${name}: ${described}. Replace the words and the photo before you sell it.`
      : `An example product for ${name}. Replace the words and the photo before you sell it.`,
    category,
  });
  return JSON.stringify({
    name,
    tagline: described ? `A starter shop for ${described}.` : "A starter shop, ready for your products.",
    heroHeadline: name,
    heroSub: `A draft shop for ${place}. The products below are samples, not for sale.`,
    about: described
      ? `${name} is a draft built from this description: ${described}. Edit every line before you take payment.`
      : `${name} is a draft shop. Edit every line before you take payment.`,
    policies: {
      shipping: templates.policyShipping,
      returns: templates.policyReturns,
      privacy: templates.policyPrivacy,
      terms: templates.policyTerms,
    },
    categories: [
      { title: "Featured", description: "Sample products for the first shelf. Rename this category." },
      { title: "Everyday", description: "A second sample category you can rename or remove." },
    ],
    products: [
      sample("Featured piece", "Featured"),
      sample("Small piece", "Featured"),
      sample("Everyday piece", "Everyday"),
      sample("Spare piece", "Everyday"),
    ],
  });
}

export function mockAiEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.QUICK_SETUP_AI_MOCK === "1" && env.NODE_ENV !== "production" && !env.VERCEL;
}

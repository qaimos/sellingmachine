const RULES: { id: string; pattern: RegExp }[] = [
  {
    id: "superlative",
    pattern: /\b(best|#1|no\.?\s*1|number one|top[- ]rated|unbeatable|world[- ]class|guaranteed)\b/i,
  },
  {
    id: "medical",
    pattern:
      /\b(cures?|heals?|treatment|clinically|miracle|disease|fda|weight loss|anti[- ]aging|detox|doctor recommended)\b/i,
  },
  {
    id: "fake_review",
    pattern:
      /\b(\d(?:\.\d)?\s*stars?|five stars|customers (love|say|rave)|as seen on|thousands of reviews|verified buyer)\b/i,
  },
  {
    id: "fake_urgency",
    pattern: /\b(act now|limited time|hurry|selling fast|ends (tonight|soon)|last chance|while supplies last|only \d+ left)\b/i,
  },
];

export function screenCopy(text: string): { ok: true } | { ok: false; violations: string[] } {
  const violations = RULES.filter((rule) => rule.pattern.test(text)).map((rule) => rule.id);
  return violations.length ? { ok: false, violations } : { ok: true };
}

export const COPY_SYSTEM_PROMPT = [
  "You write catalog copy for one product.",
  "Use only the facts in the user message. Do not invent materials, certifications, reviews, or stock levels.",
  "Do not make medical claims. Do not say best, number one, guaranteed, or world-class.",
  "Do not invent reviews, star ratings, or quotes from customers.",
  "Do not create urgency (no limited time, act now, hurry, or only-N-left).",
  "Do not mention discounts or compare-at prices.",
  'Return JSON only: {"title","description","seoTitle","seoDescription"}.',
  "seoTitle is at most 60 characters. seoDescription is at most 155 characters.",
].join(" ");

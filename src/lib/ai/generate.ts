import { clip } from "../money";
import { COPY_SYSTEM_PROMPT, screenCopy } from "./screen";

export type ProductCopy = {
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
};

export function templateCopy(input: {
  title: string;
  description: string;
  variantTitles: string[];
  shipTo: string[];
  brand: string;
}): ProductCopy {
  const title = input.title.replace(/\s+/g, " ").trim();
  const variants = input.variantTitles.map((item) => item.trim()).filter(Boolean).slice(0, 4);
  const ships = input.shipTo.filter(Boolean).join(", ");
  const factual = [
    stripUnsafe(input.description),
    variants.length ? `Options: ${variants.join(", ")}.` : "",
    ships ? `Ships to ${ships}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const copy: ProductCopy = {
    title,
    description: factual || title,
    seoTitle: clip(`${title} | ${input.brand}`.replace(/\s+\|\s+$/, ""), 60),
    seoDescription: clip(factual || title, 155),
  };
  if (screenCopy(Object.values(copy).join("\n")).ok) return copy;
  const plain = [title, ships ? `Ships to ${ships}.` : ""].filter(Boolean).join(". ").replace(/\.\./g, ".");
  return {
    title,
    description: plain,
    seoTitle: clip(title, 60),
    seoDescription: clip(plain, 155),
  };
}

function stripUnsafe(value: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return screenCopy(clean).ok ? clean : "";
}

export function parseCopy(raw: string): ProductCopy | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const json = JSON.parse(match[0]) as Partial<ProductCopy>;
    if (!json.title || !json.description || !json.seoTitle || !json.seoDescription) return null;
    if ([json.title, json.description, json.seoTitle, json.seoDescription].some((part) => typeof part !== "string")) {
      return null;
    }
    return {
      title: json.title.trim(),
      description: json.description.trim(),
      seoTitle: json.seoTitle.trim(),
      seoDescription: json.seoDescription.trim(),
    };
  } catch {
    return null;
  }
}

export async function generateProductCopy(input: {
  facts: string;
  complete: (prompt: string) => Promise<string>;
}): Promise<{ ok: true; copy: ProductCopy } | { ok: false; violations: string[] }> {
  let violations = ["The model did not return catalog JSON."];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt =
      attempt === 0
        ? `${COPY_SYSTEM_PROMPT}\n\nFacts:\n${input.facts}`
        : `${COPY_SYSTEM_PROMPT}\n\nRewrite the copy. Remove these problems: ${violations.join(", ")}.\n\nFacts:\n${input.facts}`;
    let raw: string;
    try {
      raw = await input.complete(prompt);
    } catch (error) {
      return { ok: false, violations: [error instanceof Error ? error.message : "AI request failed"] };
    }
    const parsed = parseCopy(raw);
    if (!parsed) {
      violations = ["Response was not JSON with title, description, seoTitle, and seoDescription"];
      continue;
    }
    const copy: ProductCopy = {
      ...parsed,
      seoTitle: clip(parsed.seoTitle, 60),
      seoDescription: clip(parsed.seoDescription, 155),
    };
    const screened = screenCopy(Object.values(copy).join("\n"));
    if (screened.ok) return { ok: true, copy };
    violations = screened.violations;
  }
  return { ok: false, violations };
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** OpenAI-compatible chat completions. Defaults to OpenRouter. Returns null when no key is set. */
export async function completeWithAi(
  prompt: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: FetchLike = fetch,
): Promise<string | null> {
  const key = env.AI_API_KEY;
  if (!key) return null;
  const base = (env.AI_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/$/, "");
  const response = await fetchImpl(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: env.AI_MODEL || "openai/gpt-4o-mini",
      temperature: 0.2,
      messages: [
        { role: "system", content: COPY_SYSTEM_PROMPT },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok) throw new Error(`AI provider returned ${response.status}`);
  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = json.choices?.[0]?.message?.content;
  if (!text?.trim()) throw new Error("AI provider returned an empty response");
  return text;
}

import { countryByCode } from "./countries";
import type { ProviderId } from "./providers";
import type { ShopAnswers } from "./plan";

export const SHOP_SYSTEM = [
  "You draft a small online shop from the owner's description.",
  "Return JSON only with name, tagline, heroHeadline, heroSub, about, policies, categories, and products.",
  "policies has shipping, returns, privacy, and terms. Each policy is a starter draft the owner will replace.",
  "categories is 2 or 3 items with title and description.",
  "products is 4 items with title, description, and category. Category must match a category title.",
  "Do not invent reviews, star ratings, customer quotes, or sales figures.",
  "Do not say best, bestseller, number one, guaranteed, award-winning, or as seen on.",
  "Do not make medical claims. Do not mention discounts or compare-at prices.",
  "Do not invent certifications, awards, or exact shipping times.",
  "Describe products as examples the merchant will replace. Do not set a price.",
  "Do not repeat any API key, token, or secret. None is in this prompt.",
].join(" ");

export function shopPrompt(answers: ShopAnswers, problems?: string[]): string {
  const country = countryByCode(answers.country);
  const lines = [
    `Shop description: ${answers.description}`,
    answers.name.trim() ? `Shop name, use this exactly: ${answers.name.trim()}` : "Suggest a short shop name.",
    `Country: ${country?.name ?? answers.country}`,
    `Currency code: ${answers.currency}`,
    "Write policies as drafts. Say that the shipping rate is not confirmed yet.",
    "Product descriptions must not include reviews, ratings, or sales claims.",
  ];
  if (problems?.length) lines.push(`Rewrite and remove these problems: ${problems.join(", ")}.`);
  return lines.join("\n");
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function textFromOpenAi(payload: unknown): string {
  const json = payload as { choices?: { message?: { content?: string } }[] };
  return json.choices?.[0]?.message?.content?.trim() || "";
}

function textFromAnthropic(payload: unknown): string {
  const json = payload as { content?: { type?: string; text?: string }[] };
  const block = json.content?.find((entry) => entry.type === "text" && entry.text);
  return block?.text?.trim() || "";
}

async function postJson(fetchImpl: FetchLike, url: string, headers: Record<string, string>, body: unknown): Promise<{ ok: true; payload: unknown } | { ok: false; status: number }> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) return { ok: false, status: response.status };
  try {
    return { ok: true, payload: await response.json() };
  } catch {
    return { ok: false, status: response.status };
  }
}

/** OpenAI-compatible or Anthropic messages. Throws a status-only error. Never logs the key. */
export async function completeShop(input: {
  provider: ProviderId;
  model: string;
  apiKey: string;
  prompt: string;
  fetchImpl?: FetchLike;
}): Promise<string> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const user = input.prompt;
  if (input.provider === "anthropic") {
    const result = await postJson(
      fetchImpl,
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": input.apiKey, "anthropic-version": "2023-06-01" },
      {
        model: input.model,
        max_tokens: 2200,
        temperature: 0.4,
        system: SHOP_SYSTEM,
        messages: [{ role: "user", content: user }],
      },
    );
    if (!result.ok) throw new Error(`AI provider returned ${result.status}`);
    const text = textFromAnthropic(result.payload);
    if (!text) throw new Error("AI provider returned an empty response");
    return text;
  }
  const base = input.provider === "openai" ? "https://api.openai.com/v1" : "https://openrouter.ai/api/v1";
  const messages = [
    { role: "system", content: SHOP_SYSTEM },
    { role: "user", content: user },
  ];
  let result = await postJson(fetchImpl, `${base}/chat/completions`, { Authorization: `Bearer ${input.apiKey}` }, {
    model: input.model,
    temperature: 0.4,
    response_format: { type: "json_object" },
    messages,
  });
  if (!result.ok && result.status === 400) {
    result = await postJson(fetchImpl, `${base}/chat/completions`, { Authorization: `Bearer ${input.apiKey}` }, {
      model: input.model,
      temperature: 0.4,
      messages,
    });
  }
  if (!result.ok) throw new Error(`AI provider returned ${result.status}`);
  const text = textFromOpenAi(result.payload);
  if (!text) throw new Error("AI provider returned an empty response");
  return text;
}

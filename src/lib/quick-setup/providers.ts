export const PROVIDER_IDS = ["openrouter", "openai", "anthropic"] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];

export type ProviderInfo = {
  id: ProviderId;
  label: string;
  hint: string;
  defaultModel: string;
  preferred: boolean;
};

export const PROVIDERS: ProviderInfo[] = [
  {
    id: "openrouter",
    label: "OpenRouter",
    hint: "One key, many models. The usual choice here.",
    defaultModel: "openai/gpt-4o-mini",
    preferred: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    hint: "Use an OpenAI API key.",
    defaultModel: "gpt-4o-mini",
    preferred: false,
  },
  {
    id: "anthropic",
    label: "Anthropic",
    hint: "Use a Claude API key.",
    defaultModel: "claude-haiku-4-5",
    preferred: false,
  },
];

export function providerById(id: string): ProviderInfo | null {
  return PROVIDERS.find((provider) => provider.id === id) ?? null;
}

export function isProviderId(id: string): id is ProviderId {
  return PROVIDER_IDS.includes(id as ProviderId);
}

/** Cheap authenticated request. This does not run a completion. */
export function validationRequest(provider: ProviderId, apiKey: string): { url: string; headers: Record<string, string> } {
  if (provider === "anthropic") {
    return {
      url: "https://api.anthropic.com/v1/models",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
    };
  }
  const url = provider === "openai" ? "https://api.openai.com/v1/models" : "https://openrouter.ai/api/v1/models";
  return { url, headers: { Authorization: `Bearer ${apiKey}` } };
}

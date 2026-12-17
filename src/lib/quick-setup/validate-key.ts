import { isProviderId, validationRequest, type ProviderId } from "./providers";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const KEY_SHAPE = /^[A-Za-z0-9_\-.=+/]{12,300}$/;

export function keyShapeError(apiKey: string): string | null {
  const value = apiKey.trim();
  if (!value) return "Paste an API key.";
  if (value !== apiKey || /\s/.test(apiKey) || !KEY_SHAPE.test(value)) {
    return "That key does not look like a provider API key.";
  }
  return null;
}

/**
 * Confirms the key with a models list request. The key is sent only as a header.
 * Errors never include the response body or the key.
 */
export async function validateProviderKey(input: {
  provider: string;
  apiKey: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: true; provider: ProviderId } | { ok: false; error: string }> {
  if (!isProviderId(input.provider)) return { ok: false, error: "Pick OpenRouter, OpenAI, or Anthropic." };
  const shape = keyShapeError(input.apiKey);
  if (shape) return { ok: false, error: shape };
  const request = validationRequest(input.provider, input.apiKey.trim());
  const fetchImpl = input.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(request.url, {
      method: "GET",
      headers: request.headers,
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, error: "Could not reach that provider. Try again in a moment." };
  }
  if (response.status === 401 || response.status === 403) {
    return { ok: false, error: "That key was rejected. Check it and try again." };
  }
  if (!response.ok) {
    return { ok: false, error: "The provider did not accept a test request." };
  }
  return { ok: true, provider: input.provider };
}

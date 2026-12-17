import { describe, expect, it } from "vitest";
import { validateProviderKey } from "./validate-key";

const secret = "sk-or-v1-super-secret-api-key-xyz";

function responder(status: number, body: unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  };
  return { calls, fetchImpl };
}

describe("provider key validation", () => {
  it("checks OpenRouter with a models request and never returns the key", async () => {
    const { calls, fetchImpl } = responder(200, { data: [{ id: "openai/gpt-4o-mini" }] });
    const result = await validateProviderKey({ provider: "openrouter", apiKey: secret, fetchImpl });
    expect(result).toEqual({ ok: true, provider: "openrouter" });
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/models");
    expect(calls[0]?.init?.method).toBe("GET");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${secret}`);
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it("uses each provider's models endpoint", async () => {
    const openai = responder(200, { data: [] });
    await validateProviderKey({ provider: "openai", apiKey: secret, fetchImpl: openai.fetchImpl });
    expect(openai.calls[0]?.url).toBe("https://api.openai.com/v1/models");
    const anthropic = responder(200, { data: [] });
    await validateProviderKey({ provider: "anthropic", apiKey: secret, fetchImpl: anthropic.fetchImpl });
    expect(anthropic.calls[0]?.url).toBe("https://api.anthropic.com/v1/models");
    expect(new Headers(anthropic.calls[0]?.init?.headers).get("x-api-key")).toBe(secret);
  });

  it("rejects a bad key without reading the error body back to the caller", async () => {
    const { fetchImpl } = responder(401, { error: { message: `invalid ${secret}` } });
    const result = await validateProviderKey({ provider: "openrouter", apiKey: secret, fetchImpl });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toContain(secret);
  });

  it("rejects a blank or short key before any request", async () => {
    let called = false;
    const fetchImpl = async () => {
      called = true;
      return new Response("{}", { status: 200 });
    };
    const result = await validateProviderKey({ provider: "openai", apiKey: "short", fetchImpl });
    expect(result.ok).toBe(false);
    expect(called).toBe(false);
  });
});

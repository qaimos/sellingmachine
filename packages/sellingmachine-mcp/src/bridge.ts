export type BridgeResult = {
  status: number;
  sessionId?: string;
  messages: unknown[];
};

export async function forwardJsonRpc(input: {
  url: string;
  apiKey: string;
  message: unknown;
  sessionId?: string;
  fetchImpl?: typeof fetch;
}): Promise<BridgeResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const endpoint = new URL("/api/mcp", input.url.endsWith("/") ? input.url : `${input.url}/`);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    authorization: `Bearer ${input.apiKey}`,
  };
  if (input.sessionId) headers["mcp-session-id"] = input.sessionId;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(input.message),
  });
  const sessionId = response.headers.get("mcp-session-id") || input.sessionId;
  if (response.status === 202 || response.status === 204) {
    return { status: response.status, sessionId, messages: [] };
  }
  const text = await response.text();
  const contentType = response.headers.get("content-type") || "";
  const messages = contentType.includes("text/event-stream") ? parseSse(text) : text.trim() ? [JSON.parse(text)] : [];
  return { status: response.status, sessionId, messages };
}

export function parseSse(payload: string): unknown[] {
  const messages: unknown[] = [];
  for (const block of payload.split(/\n\n+/)) {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!data) continue;
    messages.push(JSON.parse(data));
  }
  return messages;
}

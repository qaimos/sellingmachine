import { randomUUID } from "node:crypto";
import { callTool, MCP_TOOLS, type ToolContext } from "./tools";

const PROTOCOL_VERSIONS = new Set(["2024-11-05", "2025-03-26", "2025-06-18"]);

export async function handleMcpRequest(input: {
  method: string;
  header(name: string): string | null;
  body: string | null;
  authenticate(token: string): Promise<ToolContext | null>;
}): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  if (input.method === "GET") {
    return json(405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "This server accepts POST requests." } }, { Allow: "POST, DELETE" });
  }
  if (input.method === "DELETE") return { status: 204, headers: {}, body: "" };
  if (input.method !== "POST") return json(405, { error: "Method not allowed" });

  const token = bearer(input.header("authorization")) || input.header("x-api-key");
  if (!token) return json(401, { error: "Send the store API key as a bearer token." });
  const ctx = await input.authenticate(token);
  if (!ctx) return json(401, { error: "Unknown API key." });

  let message: { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    message = JSON.parse(input.body || "") as typeof message;
  } catch {
    return json(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  if (message.jsonrpc !== "2.0" || !message.method) {
    return rpc(message.id ?? null, undefined, { code: -32600, message: "Invalid Request" });
  }
  const session = input.header("mcp-session-id") || randomUUID();
  const headers = { "mcp-session-id": session };

  if (message.id === undefined) return { status: 202, headers, body: "" };

  if (message.method === "initialize") {
    const requested = String((message.params?.protocolVersion as string) || "2025-03-26");
    const protocolVersion = PROTOCOL_VERSIONS.has(requested) ? requested : "2025-03-26";
    return rpc(message.id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "sellingmachine", version: "0.1.0" },
    }, undefined, headers);
  }
  if (message.method === "ping") return rpc(message.id, {}, undefined, headers);
  if (message.method === "tools/list") {
    return rpc(message.id, { tools: MCP_TOOLS }, undefined, headers);
  }
  if (message.method === "tools/call") {
    const name = String(message.params?.name || "");
    const args = (message.params?.arguments as Record<string, unknown>) || {};
    try {
      const result = await callTool(name, args, ctx);
      return rpc(message.id, { content: [{ type: "text", text: result.text }], isError: Boolean(result.isError) }, undefined, headers);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Tool failed";
      return rpc(message.id, { content: [{ type: "text", text }], isError: true }, undefined, headers);
    }
  }
  return rpc(message.id, undefined, { code: -32601, message: `Method not found: ${message.method}` }, headers);
}

function bearer(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

function rpc(id: unknown, result?: unknown, error?: { code: number; message: string }, extra?: Record<string, string>) {
  const body = error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result };
  return json(200, body, extra);
}

function json(status: number, body: unknown, extra?: Record<string, string>) {
  return {
    status,
    headers: { "content-type": "application/json", ...extra },
    body: JSON.stringify(body),
  };
}

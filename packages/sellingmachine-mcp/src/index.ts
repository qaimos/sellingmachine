#!/usr/bin/env node
import readline from "node:readline";
import { forwardJsonRpc } from "./bridge.js";

const url = flag("--url") || process.env.SELLINGMACHINE_URL;
const apiKey = flag("--api-key") || process.env.SELLINGMACHINE_API_KEY;

if (!url || !apiKey) {
  process.stderr.write("Set SELLINGMACHINE_URL and SELLINGMACHINE_API_KEY, or pass --url and --api-key.\n");
  process.exit(1);
}

let sessionId: string | undefined;
const lines = readline.createInterface({ input: process.stdin });

lines.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  void handle(trimmed);
});

async function handle(line: string) {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  try {
    const result = await forwardJsonRpc({ url: url!, apiKey: apiKey!, message, sessionId });
    sessionId = result.sessionId || sessionId;
    for (const item of result.messages) write(item);
    if (!result.messages.length && result.status >= 400) {
      write({ jsonrpc: "2.0", id: idOf(message), error: { code: -32000, message: `Store returned HTTP ${result.status}` } });
    }
  } catch (error) {
    write({
      jsonrpc: "2.0",
      id: idOf(message),
      error: { code: -32000, message: error instanceof Error ? error.message : "Bridge failed" },
    });
  }
}

function write(message: unknown) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function idOf(message: unknown): unknown {
  if (message && typeof message === "object" && "id" in message) return (message as { id?: unknown }).id ?? null;
  return null;
}

function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

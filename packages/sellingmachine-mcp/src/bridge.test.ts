import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { forwardJsonRpc, parseSse } from "./bridge.ts";

test("forwards a tool call and keeps the session id", async () => {
  const seen: { authorization?: string; session?: string; body?: string }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      seen.push({
        authorization: req.headers.authorization,
        session: req.headers["mcp-session-id"] as string | undefined,
        body: Buffer.concat(chunks).toString("utf8"),
      });
      res.writeHead(200, {
        "content-type": "application/json",
        "mcp-session-id": "sess_1",
      });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  const first = await forwardJsonRpc({
    url: `http://127.0.0.1:${address.port}`,
    apiKey: "sm_test",
    message: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  assert.equal(first.sessionId, "sess_1");
  assert.equal((first.messages[0] as { result: { tools: unknown[] } }).result.tools.length, 0);
  assert.equal(seen[0]?.authorization, "Bearer sm_test");
  const second = await forwardJsonRpc({
    url: `http://127.0.0.1:${address.port}`,
    apiKey: "sm_test",
    message: { jsonrpc: "2.0", method: "notifications/initialized" },
    sessionId: first.sessionId,
  });
  assert.equal(second.status, 200);
  assert.equal(seen[1]?.session, "sess_1");
  server.close();
});

test("reads SSE data frames", () => {
  const messages = parseSse('event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{}}\n\n');
  assert.equal((messages[0] as { id: number }).id, 1);
});

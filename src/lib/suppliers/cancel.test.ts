import { describe, expect, it } from "vitest";
import { createPrintfulClient } from "./printful";
import { createCjClient } from "./cj";

type Call = { method: string; url: string; body?: string };

function fakeFetch(handler: (call: Call) => { status?: number; body: unknown }, calls: Call[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { method: init?.method || "GET", url: String(input), body: typeof init?.body === "string" ? init.body : undefined };
    calls.push(call);
    const res = handler(call);
    return new Response(JSON.stringify(res.body), { status: res.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

describe("Printful cancelOrder", () => {
  it("deletes a draft order", async () => {
    const calls: Call[] = [];
    const client = createPrintfulClient({
      apiToken: "t",
      fetchImpl: fakeFetch((call) => (call.method === "DELETE" ? { body: { code: 200, result: { id: 9, status: "canceled" } } } : { body: { code: 200, result: { id: 9, status: "draft" } } }), calls),
    });
    expect(await client.cancelOrder("9")).toEqual({ supplierOrderId: "9", status: "canceled" });
    expect(calls.map((c) => c.method)).toEqual(["GET", "DELETE"]);
  });

  it("does not delete an already cancelled order", async () => {
    const calls: Call[] = [];
    const client = createPrintfulClient({ apiToken: "t", fetchImpl: fakeFetch(() => ({ body: { code: 200, result: { id: 9, status: "canceled" } } }), calls) });
    await client.cancelOrder("9");
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
  });

  it("throws when Printful refuses because the order is in process", async () => {
    const client = createPrintfulClient({
      apiToken: "t",
      fetchImpl: fakeFetch((call) => (call.method === "DELETE" ? { status: 400, body: { code: 400, error: { message: "Order cannot be canceled" } } } : { body: { code: 200, result: { id: 9, status: "inprocess" } } }), []),
    });
    await expect(client.cancelOrder("9")).rejects.toThrow("cannot be canceled");
  });
});

describe("CJ cancelOrder", () => {
  function cj(status: string, extra: Record<string, unknown> = {}) {
    const calls: Call[] = [];
    const client = createCjClient({
      apiKey: "k",
      delayMs: 0,
      fetchImpl: fakeFetch((call) => {
        if (call.url.includes("getAccessToken")) return { body: { code: 200, result: true, data: { accessToken: "tok" } } };
        if (call.url.includes("getOrderDetail")) return { body: { code: 200, result: true, data: { orderStatus: status, ...extra } } };
        if (call.url.includes("deleteOrder")) return { body: { code: 200, result: true, data: "1" } };
        if (call.url.includes("order/cancel")) return { body: { code: 200, result: true, data: { status: "SUCCESS" } } };
        return { body: { code: 200, result: true, data: {} } };
      }, calls),
    });
    return { client, calls };
  }

  it("deletes an unpaid created order", async () => {
    const { client, calls } = cj("CREATED");
    expect((await client.cancelOrder("1")).cancelled).toBe(true);
    expect(calls.some((c) => c.method === "DELETE" && c.url.includes("deleteOrder?orderId=1"))).toBe(true);
  });

  it("cancels an unpaid parent order", async () => {
    const { client, calls } = cj("UNPAID");
    expect((await client.cancelOrder("1")).cancelled).toBe(true);
    const cancel = calls.find((c) => c.url.endsWith("/shopping/order/cancel"));
    expect(JSON.parse(cancel?.body || "{}")).toEqual({ cjOrderId: "1", returnTo: "TRASH" });
  });

  it("does not cancel a shipped order", async () => {
    const { client, calls } = cj("SHIPPED", { trackNumber: "LX1" });
    const result = await client.cancelOrder("1");
    expect(result.cancelled).toBe(false);
    expect(calls.some((c) => c.method === "DELETE" || c.url.endsWith("/shopping/order/cancel"))).toBe(false);
  });

  it("reports paid unshipped orders as not cancellable", async () => {
    const { client } = cj("UNSHIPPED");
    const result = await client.cancelOrder("1");
    expect(result.cancelled).toBe(false);
    expect(result.message).toContain("UNSHIPPED");
  });
});

import { handleMcpRequest } from "@/lib/mcp/http";
import { contextForApiKey } from "@/lib/mcp/context";
export const dynamic = "force-dynamic";

async function respond(request: Request) {
  const result = await handleMcpRequest({
    method: request.method,
    header: (name) => request.headers.get(name),
    body: request.method === "POST" ? await request.text() : null,
    authenticate: async (token) => {
      try {
        return await contextForApiKey(token);
      } catch (error) {
        console.error(error);
        return null;
      }
    },
  });
  return new Response(result.body, { status: result.status, headers: result.headers });
}

export const GET = respond;
export const POST = respond;
export const DELETE = respond;

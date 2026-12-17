import { cookies, headers } from "next/headers";
import { QUICK_SETUP_COOKIE } from "@/lib/quick-setup/config";
import { handleQuickSetup } from "@/lib/quick-setup/handle";
import { prismaQuickRepo } from "@/lib/quick-setup/repo";
import { STORE_COOKIE } from "@/lib/auth";
import { adminAuthed } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function context(request: Request, method: "GET" | "POST") {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "localhost";
  const jar = await cookies();
  let body: unknown = null;
  if (method === "POST") {
    const text = await request.text();
    if (text.length > 20_000) return { error: Response.json({ ok: false, error: "That request is too large." }, { status: 413 }) };
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
  }
  return {
    authed: await adminAuthed(),
    method,
    body,
    host,
    storeId: jar.get(QUICK_SETUP_COOKIE)?.value ?? null,
    env: process.env,
    repo: prismaQuickRepo(),
  };
}

function remember(storeId: string | undefined, status: number) {
  if (!storeId || status >= 400) return;
  return cookies().then((jar) => {
    const secure = process.env.NODE_ENV === "production";
    jar.set(QUICK_SETUP_COOKIE, storeId, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 90 });
    jar.set(STORE_COOKIE, storeId, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 30 });
  });
}

export async function GET(request: Request) {
  try {
    const input = await context(request, "GET");
    if ("error" in input) return input.error;
    const result = await handleQuickSetup(input);
    return Response.json(result.body, { status: result.status });
  } catch {
    return Response.json({ ok: false, error: "Quick setup could not use the database." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const input = await context(request, "POST");
    if ("error" in input) return input.error;
    const result = await handleQuickSetup(input);
    await remember(result.storeId, result.status);
    return Response.json(result.body, { status: result.status });
  } catch {
    return Response.json({ ok: false, error: "Quick setup could not use the database." }, { status: 500 });
  }
}

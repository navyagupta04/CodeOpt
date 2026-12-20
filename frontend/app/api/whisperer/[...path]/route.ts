import { NextRequest, NextResponse } from "next/server";
import { hasSession, SESSION_COOKIE } from "@/lib/auth-store";
import { acceptsOrigin } from "@/lib/request-origin";

export const runtime = "nodejs";

const rules = {
  GET: /^(workspace|settings|indexing|repos\/repo_[a-f0-9]{16}|reports\/report_[a-f0-9]{16}|snapshots\/snap_[a-f0-9]{16}(\/(explorer|evidence|source))?)$/,
  POST: /^(settings|repos|repos\/repo_[a-f0-9]{16}\/snapshots|snapshots\/snap_[a-f0-9]{16}\/label|reports\/report_[a-f0-9]{16}\/label|search|ask|analyze)$/,
  DELETE: /^repos\/repo_[a-f0-9]{16}$/,
};
type Context = { params: Promise<{ path: string[] }> };

async function forward(request: NextRequest, { params }: Context) {
  const path = (await params).path.join("/");
  const method = request.method as keyof typeof rules;
  if (!rules[method]?.test(path)) return NextResponse.json({ message: "Unknown API route" }, { status: 404 });
  if (!hasSession(request.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.json({ message: "Sign in to use the workspace." }, {
      status: 401, headers: { "Cache-Control": "no-store" },
    });
  }
  const origin = request.headers.get("origin");
  if (method !== "GET" && origin && !acceptsOrigin(request, origin)) {
    return NextResponse.json({ message: "Cross-origin request denied" }, { status: 403 });
  }
  if (method === "POST" && !request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ message: "Expected JSON" }, { status: 415 });
  }

  const base = process.env.WHISPERER_API_URL ?? "http://127.0.0.1:8000";
  try {
    const response = await fetch(new URL("/" + path + request.nextUrl.search, base), {
      method, body: method === "POST" ? await request.text() : undefined,
      headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
      cache: "no-store", signal: AbortSignal.timeout(path.endsWith("/snapshots") ? 600_000 : 120_000),
    });
    return new NextResponse(response.body, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json",
        "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return NextResponse.json({ message: "Code Opt took too long. Reload the workspace to check whether the snapshot finished." }, { status: 504 });
    }
    return NextResponse.json({ message: "Cannot reach the Code Opt API. Start the local backend and retry." }, { status: 503 });
  }
}

export const GET = forward;
export const POST = forward;
export const DELETE = forward;

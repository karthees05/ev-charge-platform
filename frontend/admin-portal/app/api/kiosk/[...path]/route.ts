import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";
const cookie = "ev-kiosk";
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
};
const endpoints: Record<string, string> = {
  chargers: "GET",
  visit: "GET,POST",
  authorise: "POST",
  start: "POST",
  stop: "POST",
  reset: "POST",
  receipt: "GET",
};
async function handle(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  const action = path.join("/");
  if (!endpoints[action]?.split(",").includes(request.method))
    return NextResponse.json({ error: "Not found" }, { status: 404, headers });
  if (
    request.method === "POST" &&
    request.headers.get("origin") !==
      (process.env.KIOSK_ORIGIN ??
        `${request.nextUrl.protocol}//${request.headers.get("host")}`)
  )
    return NextResponse.json(
      { error: "Same-origin kiosk request required" },
      { status: 403, headers },
    );
  if (!process.env.API_KEY)
    return NextResponse.json(
      { error: "Kiosk server is not configured" },
      { status: 503, headers },
    );
  const saved = request.cookies.get(cookie)?.value?.split(".") ?? [];
  const token = saved[1];
  const supplied = request.headers.get("x-kiosk-visit") ?? "";
  const visit = action === "reset" && !supplied ? (saved[0] ?? "") : supplied;
  if (supplied && supplied !== saved[0])
    return NextResponse.json(
      { error: "This customer visit has ended. Start again." },
      { status: 401, headers },
    );
  if (
    action !== "chargers" &&
    !(action === "visit" && request.method === "POST") &&
    (!token || !visit)
  ) {
    const response = NextResponse.json(
      action === "reset"
        ? { cleared: true }
        : { error: "This customer visit has ended. Start again." },
      { status: action === "reset" ? 200 : 401, headers },
    );
    if (action === "reset")
      response.cookies.set(cookie, "", {
        path: "/api/kiosk",
        maxAge: 0,
        httpOnly: true,
        sameSite: "strict",
      });
    return response;
  }
  let body: unknown;
  if (request.method === "POST") {
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid kiosk request" },
        { status: 400, headers },
      );
    }
    if (JSON.stringify(body).length > 2048)
      return NextResponse.json(
        { error: "Kiosk request is too large" },
        { status: 400, headers },
      );
  }
  try {
    const upstream = await fetch(
      `${process.env.BACKEND_URL ?? "http://127.0.0.1:3001"}/api/kiosk/${action}`,
      {
        method: request.method,
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": process.env.API_KEY,
          "X-Kiosk-Token": token ?? "",
          "X-Kiosk-Visit": visit,
        },
        body: request.method === "POST" ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      },
    );
    const data = await upstream.json();
    const response = NextResponse.json(
      upstream.ok
        ? (data.visit ?? data)
        : {
            error:
              typeof data.message === "string"
                ? data.message
                : "The kiosk request could not be completed.",
          },
      { status: upstream.status, headers },
    );
    if (upstream.ok && action === "visit" && request.method === "POST")
      response.cookies.set(cookie, `${data.visit.id}.${data.token}`, {
        httpOnly: true,
        sameSite: "strict",
        secure: (process.env.KIOSK_ORIGIN ?? request.nextUrl.origin).startsWith(
          "https:",
        ),
        path: "/api/kiosk",
        maxAge: 86400,
      });
    if (action === "reset" && (upstream.ok || upstream.status === 401))
      response.cookies.set(cookie, "", {
        httpOnly: true,
        sameSite: "strict",
        path: "/api/kiosk",
        maxAge: 0,
      });
    return response;
  } catch {
    const response = NextResponse.json(
      action === "reset"
        ? {
            cleared: true,
            message:
              "Controls cleared locally. The station may still be charging.",
          }
        : {
            error:
              "The charging service is unavailable. Check the vehicle; do not assume a request failed or stopped charging.",
          },
      { status: action === "reset" ? 200 : 503, headers },
    );
    if (action === "reset")
      response.cookies.set(cookie, "", {
        httpOnly: true,
        sameSite: "strict",
        path: "/api/kiosk",
        maxAge: 0,
      });
    return response;
  }
}
export { handle as GET, handle as POST };

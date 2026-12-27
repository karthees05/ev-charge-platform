import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  if (path.join("/") !== "overview")
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!process.env.API_KEY)
    return NextResponse.json(
      { error: "Configure API_KEY in the server environment" },
      { status: 503 },
    );
  try {
    const response = await fetch(
      `${process.env.BACKEND_URL ?? "http://127.0.0.1:3001"}/api/overview`,
      {
        headers: { "X-API-Key": process.env.API_KEY },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) throw new Error(`Backend returned ${response.status}`);
    return NextResponse.json(await response.json(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Platform unavailable. Check the backend and database." },
      { status: 503 },
    );
  }
}

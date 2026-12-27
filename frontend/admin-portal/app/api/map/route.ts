import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  if (!process.env.API_KEY)
    return NextResponse.json(
      { error: "Map service is not configured." },
      { status: 503, headers },
    );
  try {
    const response = await fetch(
      `${process.env.BACKEND_URL ?? "http://127.0.0.1:3001"}/api/map`,
      {
        headers: { "X-API-Key": process.env.API_KEY },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) throw new Error("Map unavailable");
    return NextResponse.json(await response.json(), { headers });
  } catch {
    return NextResponse.json(
      { error: "Live updates unavailable. Check the backend connection." },
      { status: 503, headers },
    );
  }
}

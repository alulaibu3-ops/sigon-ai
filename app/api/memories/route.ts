import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "Memory is stored locally in your browser. Server memory endpoints are disabled." },
    { status: 410 },
  );
}

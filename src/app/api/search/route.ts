import { NextRequest, NextResponse } from "next/server";
import { searchLegislation } from "@/lib/legislation";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? "";
  const hits = await searchLegislation(query);
  return NextResponse.json({ query, hits });
}

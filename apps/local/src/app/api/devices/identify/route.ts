import { NextResponse } from "next/server";
import { getMesIdentity } from "@/lib/mes-identity";

export const dynamic = "force-dynamic";

/**
 * Unauthenticated LAN identity for Raspberry Pi discovery.
 * Minimal fields only — never tokens, users, or database details.
 */
export function GET() {
  return NextResponse.json(getMesIdentity(), {
    headers: { "Cache-Control": "no-store" },
  });
}

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createLogger } from "@/lib/logger";
import {
  DeviceAuthError,
  ProductionCountError,
  recordProductionCount,
} from "@/lib/services/device-production-count.service";
import { productionCountBodySchema } from "@/lib/validation/device-production-count.schema";

const log = createLogger("device-production-count-api");

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

export async function POST(request: Request) {
  try {
    const json: unknown = await request.json();
    const body = productionCountBodySchema.parse(json);
    const token = extractBearerToken(request);
    const forwarded = request.headers.get("x-forwarded-for");
    const ipAddress = forwarded?.split(",")[0]?.trim() || undefined;

    const result = await recordProductionCount(body, token, ipAddress);
    // Pi treats HTTP 409 as duplicate / already processed; keep body.duplicate.
    if (result.duplicate) {
      return NextResponse.json(result, { status: 409 });
    }
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues.map((i) => i.message).join("; "),
        },
        { status: 400 },
      );
    }
    if (error instanceof DeviceAuthError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }
    if (error instanceof ProductionCountError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }

    log.error("Unhandled production-count failure", {
      err: error instanceof Error ? error : { message: String(error) },
    });
    return NextResponse.json(
      { success: false, error: "Failed to record production count" },
      { status: 500 },
    );
  }
}

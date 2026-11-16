import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createLogger } from "@/lib/logger";
import {
  DeviceAuthError,
  ProductionCountError,
  recordProductionCount,
  toProductionCountErrorResponse,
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
    let json: unknown;
    try {
      json = await request.json();
    } catch {
      throw new ProductionCountError(
        "Request body must be valid JSON",
        400,
        "INVALID_INPUT",
      );
    }
    const body = productionCountBodySchema.parse(json);
    const token = extractBearerToken(request);
    const forwarded = request.headers.get("x-forwarded-for");
    const ipAddress = forwarded?.split(",")[0]?.trim() || undefined;

    const result = await recordProductionCount(body, token, ipAddress);
    // Pi treats HTTP 409 + duplicate:true (code DUPLICATE) as already processed.
    if (result.duplicate) {
      return NextResponse.json(result, { status: 409 });
    }
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    const known =
      error instanceof ZodError ||
      error instanceof DeviceAuthError ||
      error instanceof ProductionCountError;
    if (!known) {
      log.error("Unhandled production-count failure", {
        err: error instanceof Error ? error : { message: String(error) },
      });
    }
    const { status, body } = toProductionCountErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}

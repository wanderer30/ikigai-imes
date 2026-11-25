import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createLogger } from "@/lib/logger";
import {
  DeviceAuthError,
  recordDeviceHeartbeat,
} from "@/lib/services/device-heartbeat.service";
import { deviceHeartbeatBodySchema } from "@/lib/validation/device-heartbeat.schema";

const log = createLogger("device-heartbeat-api");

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
      return NextResponse.json(
        { success: false, error: "Request body must be valid JSON", code: "INVALID_INPUT" },
        { status: 400 },
      );
    }
    const body = deviceHeartbeatBodySchema.parse(json);
    const token = extractBearerToken(request);
    const result = await recordDeviceHeartbeat(body.deviceCode, token);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: error.issues.map((issue) => issue.message).join("; "),
          code: "INVALID_INPUT",
        },
        { status: 400 },
      );
    }
    if (error instanceof DeviceAuthError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: error.status },
      );
    }
    log.error("Unhandled heartbeat failure", {
      err: error instanceof Error ? error : { message: String(error) },
    });
    return NextResponse.json(
      {
        success: false,
        error: "Failed to record heartbeat",
        code: "INTERNAL_ERROR",
      },
      { status: 500 },
    );
  }
}

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { resolveMesDataDir } from "@/lib/mes-data-dir";

export const PASSWORD_CHANGE_MARKER_FILENAME = "require-password-change";
export const PASSWORD_CHANGE_MARKER_VERSION = 1 as const;

/**
 * Marker file format (JSON only):
 * {
 *   "version": 1,
 *   "usernames": ["admin"]
 * }
 *
 * - Missing file → normal authentication (no marker force-change).
 * - Present + valid → force change for listed usernames only.
 * - Present + unreadable/malformed → fail closed (caller must deny protected access).
 */
export type PasswordChangeMarker = {
  version: typeof PASSWORD_CHANGE_MARKER_VERSION;
  usernames: string[];
};

export type MarkerReadResult =
  | { status: "missing" }
  | { status: "ok"; marker: PasswordChangeMarker }
  | { status: "error"; reason: string };

const USERNAME_RE = /^[a-zA-Z0-9._-]+$/;

export function passwordChangeMarkerPath(
  dataDir: string = resolveMesDataDir(),
): string {
  return path.join(dataDir, PASSWORD_CHANGE_MARKER_FILENAME);
}

export function parsePasswordChangeMarker(raw: string): PasswordChangeMarker {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Marker is not valid JSON");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Marker must be a JSON object");
  }

  const obj = parsed as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  if (keys.length !== 2 || keys[0] !== "usernames" || keys[1] !== "version") {
    throw new Error('Marker must contain only "version" and "usernames"');
  }

  if (obj.version !== PASSWORD_CHANGE_MARKER_VERSION) {
    throw new Error(`Unsupported marker version: ${String(obj.version)}`);
  }

  if (!Array.isArray(obj.usernames)) {
    throw new Error('"usernames" must be an array');
  }

  const usernames: string[] = [];
  const seen = new Set<string>();
  for (const entry of obj.usernames) {
    if (typeof entry !== "string" || !entry.trim()) {
      throw new Error("Each username must be a non-empty string");
    }
    const username = entry.trim();
    if (!USERNAME_RE.test(username)) {
      throw new Error(`Invalid username in marker: ${username}`);
    }
    if (seen.has(username)) {
      throw new Error(`Duplicate username in marker: ${username}`);
    }
    seen.add(username);
    usernames.push(username);
  }

  return { version: PASSWORD_CHANGE_MARKER_VERSION, usernames };
}

export function readPasswordChangeMarker(
  dataDir: string = resolveMesDataDir(),
): MarkerReadResult {
  const filePath = passwordChangeMarkerPath(dataDir);
  if (!existsSync(filePath)) {
    return { status: "missing" };
  }

  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: "error", reason: `Marker unreadable: ${message}` };
  }

  try {
    const marker = parsePasswordChangeMarker(raw);
    return { status: "ok", marker };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: "error", reason: `Marker malformed: ${message}` };
  }
}

function writeMarkerAtomic(
  dataDir: string,
  marker: PasswordChangeMarker,
): void {
  mkdirSync(dataDir, { recursive: true });
  const filePath = passwordChangeMarkerPath(dataDir);
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const payload = `${JSON.stringify(
    {
      version: marker.version,
      usernames: marker.usernames,
    },
    null,
    2,
  )}\n`;
  writeFileSync(tempPath, payload, "utf8");
  renameSync(tempPath, filePath);
}

/**
 * Remove a username from the marker. Missing file is a no-op success.
 * Error/malformed marker throws (caller must not report password-change success).
 */
export function removeUsernameFromPasswordChangeMarker(
  username: string,
  dataDir: string = resolveMesDataDir(),
): { removed: boolean; deletedFile: boolean } {
  const result = readPasswordChangeMarker(dataDir);
  if (result.status === "missing") {
    return { removed: false, deletedFile: false };
  }
  if (result.status === "error") {
    throw new Error(result.reason);
  }

  const next = result.marker.usernames.filter((u) => u !== username);
  if (next.length === result.marker.usernames.length) {
    return { removed: false, deletedFile: false };
  }

  const filePath = passwordChangeMarkerPath(dataDir);
  if (next.length === 0) {
    unlinkSync(filePath);
    return { removed: true, deletedFile: true };
  }

  writeMarkerAtomic(dataDir, {
    version: PASSWORD_CHANGE_MARKER_VERSION,
    usernames: next,
  });
  return { removed: true, deletedFile: false };
}

/** Test/vendor helper — writes a valid marker atomically. */
export function writePasswordChangeMarker(
  usernames: string[],
  dataDir: string = resolveMesDataDir(),
): void {
  const marker = parsePasswordChangeMarker(
    JSON.stringify({
      version: PASSWORD_CHANGE_MARKER_VERSION,
      usernames,
    }),
  );
  writeMarkerAtomic(dataDir, marker);
}

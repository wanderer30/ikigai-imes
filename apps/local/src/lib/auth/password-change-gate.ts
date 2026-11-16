import { createLogger } from "@/lib/logger";
import {
  isKnownDefaultPassword,
  passwordHashMatchesKnownDefault,
} from "@/lib/auth/default-passwords";
import {
  readPasswordChangeMarker,
  type MarkerReadResult,
} from "@/lib/auth/password-change-marker";
import { resolveMesDataDir } from "@/lib/mes-data-dir";

const log = createLogger("password-change-gate");

export type PasswordChangeGate = {
  mustChangePassword: boolean;
  /** True when marker exists but is unreadable/malformed — fail closed. */
  passwordGateError: boolean;
  markerStatus: MarkerReadResult["status"];
  reason?: string;
};

export type PasswordChangeGateInput = {
  username: string;
  /** Submitted plaintext at login (optional). */
  plaintextPassword?: string;
  /** Stored bcrypt hash (optional; used on JWT refresh). */
  passwordHash?: string;
  dataDir?: string;
};

/**
 * Decide whether the user must change their password before protected access.
 * Fail closed when the recovery marker is present but invalid.
 */
export async function evaluatePasswordChangeGate(
  input: PasswordChangeGateInput,
): Promise<PasswordChangeGate> {
  const dataDir = input.dataDir ?? resolveMesDataDir();
  const marker = readPasswordChangeMarker(dataDir);

  if (marker.status === "error") {
    log.error("Password-change recovery marker is invalid; failing closed", {
      reason: marker.reason,
      username: input.username,
      dataDir,
    });
    return {
      mustChangePassword: true,
      passwordGateError: true,
      markerStatus: "error",
      reason: marker.reason,
    };
  }

  if (
    marker.status === "ok" &&
    marker.marker.usernames.includes(input.username)
  ) {
    return {
      mustChangePassword: true,
      passwordGateError: false,
      markerStatus: "ok",
      reason: "listed_in_recovery_marker",
    };
  }

  if (
    input.plaintextPassword != null &&
    isKnownDefaultPassword(input.plaintextPassword)
  ) {
    return {
      mustChangePassword: true,
      passwordGateError: false,
      markerStatus: marker.status,
      reason: "known_default_password",
    };
  }

  if (
    input.passwordHash != null &&
    (await passwordHashMatchesKnownDefault(input.passwordHash))
  ) {
    return {
      mustChangePassword: true,
      passwordGateError: false,
      markerStatus: marker.status,
      reason: "password_hash_matches_default",
    };
  }

  return {
    mustChangePassword: false,
    passwordGateError: false,
    markerStatus: marker.status,
  };
}

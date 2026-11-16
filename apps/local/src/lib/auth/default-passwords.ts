import bcrypt from "bcryptjs";

/** Seeded bootstrap passwords — must never remain in production use. */
export const KNOWN_DEFAULT_PASSWORDS = ["admin123", "user123"] as const;

export function isKnownDefaultPassword(password: string): boolean {
  return (KNOWN_DEFAULT_PASSWORDS as readonly string[]).includes(password);
}

/** True when the stored hash still verifies as a known default plaintext. */
export async function passwordHashMatchesKnownDefault(
  passwordHash: string,
): Promise<boolean> {
  for (const candidate of KNOWN_DEFAULT_PASSWORDS) {
    if (await bcrypt.compare(candidate, passwordHash)) return true;
  }
  return false;
}

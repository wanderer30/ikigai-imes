import { hostname } from "node:os";
import { currentFingerprint } from "@/lib/fingerprint";

/** Non-secret product id advertised in mDNS TXT and GET /api/devices/identify. */
export const MES_PRODUCT_ID = "ikigai-mes";

/** Bonjour/mDNS service type → `_ikigai-mes._tcp`. */
export const MES_MDNS_SERVICE_TYPE = "ikigai-mes";

export const MES_MDNS_PROTOCOL = "tcp";

export const MES_APP_TXT = "mes-digital-paperwork";

const FINGERPRINT_PREFIX_LEN = 12;
const INSTANCE_MAX_LEN = 63;

export type MesIdentity = {
  product: typeof MES_PRODUCT_ID;
  instance: string;
};

export type MdnsTxtRecords = {
  product: string;
  app: string;
  instance: string;
  port: string;
};

function envString(
  env: NodeJS.Dict<string> | undefined,
  key: string,
): string | undefined {
  const raw = env?.[key]?.trim();
  return raw ? raw : undefined;
}

/** DNS-SD instance labels: lowercase, hyphenated, max 63 chars. */
export function sanitizeInstanceLabel(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, INSTANCE_MAX_LEN);
  return cleaned || "mes";
}

export function getMesHttpPort(
  env: NodeJS.Dict<string> = process.env,
): number {
  const raw = envString(env, "PORT") ?? "3000";
  return /^\d+$/.test(raw) ? Number(raw) : 3000;
}

export function isMdnsDisabled(
  env: NodeJS.Dict<string> = process.env,
): boolean {
  return env.MES_MDNS_DISABLE === "1";
}

/**
 * Deterministic per-install instance name.
 *
 * Priority:
 * 1. MES_INSTANCE (explicit; what the Pi matches as MES_INSTANCE)
 * 2. MES_MDNS_NAME (legacy advertise-name override)
 * 3. `{hostnameSlug|mes}-{fingerprintPrefix}`
 */
export function resolveMesInstanceName(
  env: NodeJS.Dict<string> = process.env,
  fingerprint?: string,
): string {
  const explicit = envString(env, "MES_INSTANCE");
  if (explicit) return sanitizeInstanceLabel(explicit);

  const legacyName = envString(env, "MES_MDNS_NAME");
  if (legacyName) return sanitizeInstanceLabel(legacyName);

  const id = (fingerprint ?? currentFingerprint())
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, FINGERPRINT_PREFIX_LEN);
  const unique = id || sanitizeInstanceLabel(hostname()).slice(0, FINGERPRINT_PREFIX_LEN);
  const slug =
    envString(env, "MES_HOSTNAME_SLUG") ??
    envString(env, "MES_INSTANCE_SLUG");
  const prefix = sanitizeInstanceLabel(slug || "mes").slice(
    0,
    INSTANCE_MAX_LEN - 1 - unique.length,
  );
  return `${prefix}-${unique}`;
}

export function getMesIdentity(
  env: NodeJS.Dict<string> = process.env,
  fingerprint?: string,
): MesIdentity {
  return {
    product: MES_PRODUCT_ID,
    instance: resolveMesInstanceName(env, fingerprint),
  };
}

export function buildMdnsTxtRecords(
  env: NodeJS.Dict<string> = process.env,
  fingerprint?: string,
): MdnsTxtRecords {
  const identity = getMesIdentity(env, fingerprint);
  return {
    product: identity.product,
    app: MES_APP_TXT,
    instance: identity.instance,
    port: String(getMesHttpPort(env)),
  };
}

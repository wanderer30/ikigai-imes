import { createLogger } from "@/lib/logger";
import { loadBonjourConstructor } from "@/lib/mdns-bonjour";
import {
  MES_MDNS_PROTOCOL,
  MES_MDNS_SERVICE_TYPE,
  buildMdnsTxtRecords,
  getMesHttpPort,
  isMdnsDisabled,
  resolveMesInstanceName,
} from "@/lib/mes-identity";
import { detectLanIPv4 } from "@/lib/utils/tablet-access-url";

const log = createLogger("mdns");

let stopHandle: (() => void) | null = null;

export type MdnsAdvertiseConfig =
  | { disabled: true }
  | {
      disabled: false;
      name: string;
      type: typeof MES_MDNS_SERVICE_TYPE;
      protocol: typeof MES_MDNS_PROTOCOL;
      port: number;
      lanIPv4: string | null;
      txt: ReturnType<typeof buildMdnsTxtRecords>;
    };

/**
 * Pure advertise plan (no sockets). Used by startup and tests.
 * Service type is `_ikigai-mes._tcp` (bonjour `type` + `protocol`).
 */
export function buildMdnsAdvertiseConfig(
  env: NodeJS.Dict<string> = process.env,
  lanIPv4: string | null = detectLanIPv4(),
  fingerprint?: string,
): MdnsAdvertiseConfig {
  if (isMdnsDisabled(env)) {
    return { disabled: true };
  }

  const port = getMesHttpPort(env);
  const name = resolveMesInstanceName(env, fingerprint);
  const txt = buildMdnsTxtRecords(env, fingerprint);
  return {
    disabled: false,
    name,
    type: MES_MDNS_SERVICE_TYPE,
    protocol: MES_MDNS_PROTOCOL,
    port,
    lanIPv4,
    txt,
  };
}

export type MdnsAdvertiseStartResult =
  | { ok: true; status: "disabled" | "already-running" | "started"; detail: string }
  | { ok: false; status: "failed"; detail: string };

/**
 * Advertise the MES HTTP server on the LAN via mDNS / Bonjour as `_ikigai-mes._tcp`.
 *
 * Set MES_MDNS_DISABLE=1 to skip.
 * Instance name: MES_INSTANCE, else {hostnameSlug}-{fingerprintPrefix}.
 * Failures are logged loudly but do not throw — HTTP on the LAN IP still works.
 */
export async function startMesMdnsAdvertise(): Promise<MdnsAdvertiseStartResult> {
  const config = buildMdnsAdvertiseConfig();
  if (config.disabled) {
    const detail = "mDNS advertise disabled via MES_MDNS_DISABLE=1";
    log.info(detail);
    console.log(`[mdns] ${detail}`);
    return { ok: true, status: "disabled", detail };
  }

  if (stopHandle) {
    return {
      ok: true,
      status: "already-running",
      detail: "mDNS advertise already started in this process",
    };
  }

  try {
    const Bonjour = loadBonjourConstructor();
    const bonjour = new Bonjour(
      config.lanIPv4 ? { interface: config.lanIPv4 } : undefined,
    );
    const service = bonjour.publish({
      name: config.name,
      type: config.type,
      port: config.port,
      protocol: config.protocol,
      disableIPv6: true,
      txt: { ...config.txt },
    });

    stopHandle = () => {
      try {
        service.stop();
        bonjour.destroy();
      } catch {
        // ignore shutdown errors
      }
      stopHandle = null;
    };

    const typeName = `_${config.type}._${config.protocol}`;
    log.info("mDNS service advertised", {
      type: typeName,
      name: config.name,
      port: config.port,
      lanIPv4: config.lanIPv4,
      instance: config.txt.instance,
      product: config.txt.product,
    });
    const where = config.lanIPv4 ? `${config.lanIPv4}:${config.port}` : `port ${config.port}`;
    const detail = `advertised ${typeName} as ${config.name} on ${where}`;
    console.log(`[mdns] ${detail}`);
    return { ok: true, status: "started", detail };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("Failed to start mDNS advertise (LAN IP still works)", {
      err: error instanceof Error ? error : { message },
    });
    console.error(
      `[mdns] FAILED: ${message}. Pi mDNS discovery will not work. HTTP on the LAN IP still works.`,
    );
    return { ok: false, status: "failed", detail: message };
  }
}

export function stopMesMdnsAdvertise(): void {
  if (stopHandle) stopHandle();
}

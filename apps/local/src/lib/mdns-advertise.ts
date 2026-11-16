import { createLogger } from "@/lib/logger";
import { loadBonjourConstructor, type BonjourConstructor } from "@/lib/mdns-bonjour";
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

/** How often to compare the PC LAN address with the address already advertised. */
export const MDNS_WATCH_INTERVAL_MS = 15_000;

let session: { stop: () => void } | null = null;
let exitHookInstalled = false;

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

export type MdnsAdvertiseSettings = Exclude<MdnsAdvertiseConfig, { disabled: true }>;

export type MdnsPublication = { stop: () => void };

export type MdnsAdvertiserDeps = {
  readLanIPv4: () => string | null;
  publish: (config: MdnsAdvertiseSettings) => MdnsPublication;
  schedule: (fn: () => void, intervalMs: number) => () => void;
  bindExit?: () => void;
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

/** True only when the next address is present and different from the one in use. */
export function shouldRepublish(current: string | null, next: string | null): boolean {
  return next != null && next !== current;
}

export type MdnsAdvertiseStartResult =
  | { ok: true; status: "disabled" | "already-running" | "started"; detail: string }
  | { ok: false; status: "failed"; detail: string };

function advertisedDetail(config: MdnsAdvertiseSettings): string {
  const typeName = `_${config.type}._${config.protocol}`;
  const where = config.lanIPv4 ? `${config.lanIPv4}:${config.port}` : `port ${config.port}`;
  return `advertised ${typeName} as ${config.name} on ${where}`;
}

function announce(config: MdnsAdvertiseSettings): void {
  const typeName = `_${config.type}._${config.protocol}`;
  log.info("mDNS service advertised", {
    type: typeName,
    name: config.name,
    port: config.port,
    lanIPv4: config.lanIPv4,
    instance: config.txt.instance,
    product: config.txt.product,
  });
  console.log(`[mdns] ${advertisedDetail(config)}`);
}

/**
 * Publish once, then watch the LAN address. A second start does not add a
 * timer or another advertisement. Stop clears the one timer and the service.
 */
export function beginMdnsAdvertisement(
  config: MdnsAdvertiseSettings,
  deps: MdnsAdvertiserDeps,
): MdnsAdvertiseStartResult {
  if (session) {
    return {
      ok: true,
      status: "already-running",
      detail: "mDNS advertise already started in this process",
    };
  }

  let publication: MdnsPublication | null = null;
  let clearTimer: (() => void) | null = null;
  let currentIp = config.lanIPv4;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (clearTimer) {
      clearTimer();
      clearTimer = null;
    }
    if (publication) {
      try {
        publication.stop();
      } catch {
        // ignore shutdown errors
      }
      publication = null;
    }
    if (session?.stop === stop) session = null;
  };

  try {
    publication = deps.publish(config);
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

  announce(config);

  const tick = () => {
    const next = deps.readLanIPv4();
    if (!shouldRepublish(currentIp, next) || next == null) return;
    try {
      publication?.stop();
    } catch {
      // The previous socket is abandoned; the new publish replaces it.
    }
    const nextConfig: MdnsAdvertiseSettings = { ...config, lanIPv4: next };
    try {
      publication = deps.publish(nextConfig);
      currentIp = next;
      announce(nextConfig);
    } catch (error) {
      publication = null;
      const message = error instanceof Error ? error.message : String(error);
      log.error("Failed to republish mDNS advertisement", {
        err: error instanceof Error ? error : { message },
      });
      console.error(
        `[mdns] FAILED: ${message}. Pi mDNS discovery will not work. HTTP on the LAN IP still works.`,
      );
    }
  };

  clearTimer = deps.schedule(tick, MDNS_WATCH_INTERVAL_MS);
  session = { stop };
  deps.bindExit?.();
  return { ok: true, status: "started", detail: advertisedDetail(config) };
}

function publishWithBonjour(
  Bonjour: BonjourConstructor,
  config: MdnsAdvertiseSettings,
): MdnsPublication {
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
  return {
    stop() {
      try {
        service.stop();
        bonjour.destroy();
      } catch {
        // ignore shutdown errors
      }
    },
  };
}

function ensureExitHook(): void {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.once("beforeExit", () => {
    stopMesMdnsAdvertise();
  });
}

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

  let Bonjour: BonjourConstructor;
  try {
    Bonjour = loadBonjourConstructor();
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

  const result = beginMdnsAdvertisement(config, {
    readLanIPv4: detectLanIPv4,
    publish: (settings) => publishWithBonjour(Bonjour, settings),
    schedule: (fn, intervalMs) => {
      const timer = setInterval(fn, intervalMs);
      timer.unref();
      return () => clearInterval(timer);
    },
    bindExit: ensureExitHook,
  });
  return result;
}

export function stopMesMdnsAdvertise(): void {
  session?.stop();
}

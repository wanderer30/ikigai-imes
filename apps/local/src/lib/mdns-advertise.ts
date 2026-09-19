import { createLogger } from "@/lib/logger";

const log = createLogger("mdns");

let stopHandle: (() => void) | null = null;

/**
 * Advertise the MES HTTP server on the LAN via mDNS / Bonjour.
 * Default name: mes-server → http://mes-server.local:<port>
 *
 * Set MES_MDNS_DISABLE=1 to skip. Set MES_MDNS_NAME to override the hostname label.
 */
export async function startMesMdnsAdvertise(): Promise<void> {
  if (process.env.MES_MDNS_DISABLE === "1") {
    log.info("mDNS advertise disabled via MES_MDNS_DISABLE");
    return;
  }

  if (stopHandle) return;

  const rawPort = process.env.PORT || "3000";
  const port = /^\d+$/.test(String(rawPort)) ? Number(rawPort) : 3000;
  const name = (process.env.MES_MDNS_NAME || "mes-server").trim() || "mes-server";

  try {
    const { Bonjour } = await import("bonjour-service");
    const bonjour = new Bonjour();
    const service = bonjour.publish({
      name,
      type: "http",
      port,
      protocol: "tcp",
      txt: {
        path: "/",
        app: "mes-digital-paperwork",
      },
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

    log.info("mDNS service advertised", {
      name,
      hostname: `${name}.local`,
      port,
      url: `http://${name}.local:${port}`,
    });
  } catch (error) {
    log.error("Failed to start mDNS advertise (LAN IP still works)", {
      err: error instanceof Error ? error : { message: String(error) },
    });
  }
}

export function stopMesMdnsAdvertise(): void {
  if (stopHandle) stopHandle();
}

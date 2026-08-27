import { networkInterfaces } from "node:os";

const VIRTUAL_IFACE_RE =
  /vethernet|virtualbox|vmware|hyper-v|wsl|loopback|docker|vbox|tap-windows|bluetooth/i;

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/** Same LAN pick as launcher.js — private IPv4, skip virtual adapters. */
export function detectLanIPv4(): string | null {
  const nets = networkInterfaces();
  const privatePreferred: string[] = [];
  const other: string[] = [];

  for (const name of Object.keys(nets).sort()) {
    if (VIRTUAL_IFACE_RE.test(name)) continue;
    for (const net of nets[name] ?? []) {
      const family = net.family === "IPv4" || Number(net.family) === 4;
      if (!family || net.internal || !net.address) continue;
      if (net.address.startsWith("169.254.")) continue;
      if (isPrivateIPv4(net.address)) privatePreferred.push(net.address);
      else other.push(net.address);
    }
  }

  return privatePreferred[0] ?? other[0] ?? null;
}

function isLocalhostHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

/**
 * URL tablets should open. Prefer AUTH_URL (launcher sets the LAN origin);
 * fall back to auto-detected LAN IP. Returns null when offline / no LAN.
 */
export function getTabletAccessUrl(): string | null {
  const authUrl = process.env.AUTH_URL?.trim();
  if (authUrl) {
    try {
      const parsed = new URL(authUrl);
      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        !isLocalhostHostname(parsed.hostname)
      ) {
        return parsed.origin;
      }
    } catch {
      // ignore invalid AUTH_URL
    }
  }

  const lanIp = detectLanIPv4();
  if (!lanIp) return null;
  const port = process.env.PORT || "3000";
  return `http://${lanIp}:${port}`;
}

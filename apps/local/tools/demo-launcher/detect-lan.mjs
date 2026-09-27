/**
 * Standalone LAN IPv4 picker (same rules as tablet-access-url / packaged launcher).
 * Used by the demo launcher only — no dependency on the Next.js app.
 */
import { networkInterfaces } from "node:os";

const VIRTUAL_IFACE_RE =
  /vethernet|virtualbox|vmware|hyper-v|wsl|loopback|docker|vbox|tap-windows|bluetooth/i;

function isPrivateIPv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function detectLanIPv4() {
  const nets = networkInterfaces();
  const privatePreferred = [];
  const other = [];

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

const ip = detectLanIPv4();
process.stdout.write(ip ?? "");

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { networkInterfaces, platform, arch } from "node:os";
import { readFileSync } from "node:fs";

function readMachineId(): string {
  try {
    return readFileSync("/etc/machine-id", "utf8").trim();
  } catch {
    // ignore
  }
  try {
    const out = execSync(
      'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
      { encoding: "utf8" }
    );
    const match = out.match(/MachineGuid\s+REG_SZ\s+(\S+)/);
    if (match) return match[1];
  } catch {
    // ignore
  }
  return "";
}

function primaryMacAddress(): string {
  const nets = networkInterfaces();
  const candidates: string[] = [];
  for (const name of Object.keys(nets).sort()) {
    for (const net of nets[name] ?? []) {
      if (!net.internal && net.mac && net.mac !== "00:00:00:00:00:00") {
        candidates.push(net.mac);
      }
    }
  }
  candidates.sort();
  return candidates[0] ?? "";
}

export function currentFingerprint(): string {
  const parts = [readMachineId(), primaryMacAddress(), platform(), arch()];
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

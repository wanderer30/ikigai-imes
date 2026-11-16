import path from "node:path";

/**
 * Resolve the MES data directory.
 * - Packaged: launcher sets `MES_DATA_DIR` to `<install>/data`.
 * - Dev: falls back to `<cwd>/data` (create as needed by callers).
 */
export function resolveMesDataDir(
  env: NodeJS.Dict<string> = process.env,
  cwd: string = process.cwd(),
): string {
  const configured = env.MES_DATA_DIR?.trim();
  if (configured) return path.resolve(configured);
  return path.resolve(cwd, "data");
}

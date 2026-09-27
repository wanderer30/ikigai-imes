import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const INSTRUMENTATION_JS = "instrumentation.js";

/** Where Next 15.5 `next-server` require()s the hook: {dir}/{distDir}/server/instrumentation.js */
export function builtInstrumentationPath(nextDir: string): string {
  return path.join(nextDir, "server", INSTRUMENTATION_JS);
}

/** Standalone layout after copyTracedFiles: standalone/.next/server/instrumentation.js */
export function standaloneInstrumentationPath(standaloneDir: string): string {
  return path.join(standaloneDir, ".next", "server", INSTRUMENTATION_JS);
}

export const MISSING_INSTRUMENTATION_ERROR =
  "Next.js did not emit .next/server/instrumentation.js. " +
  "This app uses src/app, so the hook must be src/instrumentation.ts " +
  "(Next 15.5 production collect looks in src/, not the project root). " +
  "Without this file the packaged MES will not advertise mDNS.";

type InstrumentationNft = { files?: string[] };

function copyNftServerFiles(
  nftPath: string,
  nextDir: string,
  standaloneDir: string,
): void {
  let parsed: InstrumentationNft;
  try {
    parsed = JSON.parse(readFileSync(nftPath, "utf8")) as InstrumentationNft;
  } catch {
    return;
  }
  const traceDir = path.dirname(nftPath);
  for (const rel of parsed.files ?? []) {
    const from = path.resolve(traceDir, rel);
    if (!existsSync(from)) continue;
    const relToNext = path.relative(nextDir, from);
    if (!relToNext || relToNext.startsWith("..") || path.isAbsolute(relToNext)) {
      continue;
    }
    const to = path.join(standaloneDir, ".next", relToNext);
    mkdirSync(path.dirname(to), { recursive: true });
    if (!existsSync(to)) {
      cpSync(from, to);
    }
  }
}

/**
 * Fail the client package if Next omitted the instrumentation hook, and
 * copy it into standalone when tracing skipped it. Packaged startServer
 * require()s this file; ENOENT is swallowed and mDNS never starts.
 */
export function ensureStandaloneInstrumentation(opts: {
  nextDir: string;
  standaloneDir: string;
}): { dest: string; copied: boolean } {
  const built = builtInstrumentationPath(opts.nextDir);
  if (!existsSync(built)) {
    throw new Error(MISSING_INSTRUMENTATION_ERROR);
  }

  const dest = standaloneInstrumentationPath(opts.standaloneDir);
  let copied = false;
  if (!existsSync(dest)) {
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(built, dest);
    copied = true;
  }

  const mapFile = `${built}.map`;
  if (existsSync(mapFile)) {
    const mapDest = `${dest}.map`;
    if (!existsSync(mapDest)) {
      cpSync(mapFile, mapDest);
    }
  }

  const nft = `${built}.nft.json`;
  if (existsSync(nft)) {
    copyNftServerFiles(nft, opts.nextDir, opts.standaloneDir);
  }

  if (!existsSync(dest)) {
    throw new Error(
      "Failed to place instrumentation.js in Next standalone output.",
    );
  }

  return { dest, copied };
}

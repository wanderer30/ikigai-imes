import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { cookies } from "next/headers";
import type { DataStore } from "../data-store";
import { createSeedDocument } from "./seed";
import { DemoStorageFullError, type StoreDocument } from "../types";

const COOKIE_PREFIX = "mes_demo_";
const MAX_CHUNKS = 40;
/** Stay under typical ~4KB cookie limits (name + value + attributes). */
const CHUNK_SIZE = 3000;

export type CookieStoreOptions = {
  /** bcrypt hashes for seeded demo users */
  getPasswordHashes: () => Promise<{ admin: string; user: string }>;
};

function encodeDocument(doc: StoreDocument): string[] {
  const compressed = compressToEncodedURIComponent(JSON.stringify(doc));
  const chunks: string[] = [];
  for (let i = 0; i < compressed.length; i += CHUNK_SIZE) {
    chunks.push(compressed.slice(i, i + CHUNK_SIZE));
  }
  if (chunks.length > MAX_CHUNKS) {
    throw new DemoStorageFullError();
  }
  return chunks;
}

function decodeDocument(chunks: string[]): StoreDocument | null {
  if (chunks.length === 0) return null;
  const compressed = chunks.join("");
  const json = decompressFromEncodedURIComponent(compressed);
  if (!json) return null;
  try {
    return JSON.parse(json) as StoreDocument;
  } catch {
    // Stale/corrupt session cookies must not crash Server Components.
    return null;
  }
}

async function readChunks(): Promise<string[]> {
  const jar = await cookies();
  const chunks: string[] = [];
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const value = jar.get(`${COOKIE_PREFIX}${i}`)?.value;
    if (!value) break;
    chunks.push(value);
  }
  return chunks;
}

async function writeChunks(chunks: string[]): Promise<void> {
  const jar = await cookies();
  // Clear old chunks beyond new length
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const name = `${COOKIE_PREFIX}${i}`;
    try {
      if (i < chunks.length) {
        jar.set(name, chunks[i], {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: process.env.NODE_ENV === "production",
          // Session cookie — no maxAge / expires → cleared when browser session ends
        });
      } else if (jar.get(name)) {
        jar.delete(name);
      }
    } catch {
      // In a Server Component render the cookie jar is read-only, so seeding
      // on a read (load() → seedFresh) throws "Cookies can only be modified in
      // a Server Action or Route Handler". Swallow it: the caller still gets
      // the in-memory document, and persistence resumes on the next mutation,
      // which always runs in a writable (action/route-handler) context.
      return;
    }
  }
}

async function clearChunks(): Promise<void> {
  const jar = await cookies();
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const name = `${COOKIE_PREFIX}${i}`;
    try {
      if (jar.get(name)) jar.delete(name);
    } catch {
      // Read-only render context — see writeChunks().
      return;
    }
  }
}

/**
 * Session-cookie backed store for the Vercel demo.
 * Data lives only in the browser session and is not retained server-side.
 */
export function createCookieStore(options: CookieStoreOptions): DataStore {
  async function seedFresh(): Promise<StoreDocument> {
    const hashes = await options.getPasswordHashes();
    const doc = createSeedDocument(hashes);
    const chunks = encodeDocument(doc);
    await writeChunks(chunks);
    return doc;
  }

  return {
    kind: "cookie",
    async load() {
      const chunks = await readChunks();
      const existing = decodeDocument(chunks);
      if (existing) return existing;
      if (chunks.length > 0) {
        // Drop unreadable chunks so the next mutation can persist a fresh doc.
        await clearChunks();
      }
      return seedFresh();
    },
    async save(doc: StoreDocument) {
      try {
        const chunks = encodeDocument(doc);
        await writeChunks(chunks);
      } catch (err) {
        if (err instanceof DemoStorageFullError) throw err;
        throw new DemoStorageFullError();
      }
    },
    async reset() {
      await clearChunks();
      return seedFresh();
    },
    async clear() {
      await clearChunks();
    },
  };
}

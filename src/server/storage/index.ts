import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { contentTypeForKey, isSafeStorageKey } from "@/lib/files";

/**
 * File storage (docs/DECISIONS.md D-12). Local disk in development; an
 * S3-compatible provider can implement the same interface later.
 *
 * Keys starting with "public/" (hall photos) may be served to anyone through
 * /files/...; everything under "private/" (legal documents) is served only
 * through an authorised route handler.
 */
export interface StorageProvider {
  put(key: string, data: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
}

export class LocalDiskStorage implements StorageProvider {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    if (!isSafeStorageKey(key)) throw new Error(`Unsafe storage key: ${key}`);
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Key escapes root");
    return full;
  }

  async put(key: string, data: Uint8Array) {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
  }

  async get(key: string) {
    try {
      const data = await readFile(this.resolve(key));
      return { data, contentType: contentTypeForKey(key) };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async delete(key: string) {
    await rm(this.resolve(key), { force: true });
  }
}

let instance: StorageProvider | null = null;

export function getStorage(): StorageProvider {
  if (instance) return instance;
  const name = process.env.STORAGE_PROVIDER ?? "local";
  switch (name) {
    case "local":
      instance = new LocalDiskStorage(path.resolve(process.env.STORAGE_DIR ?? ".storage"));
      return instance;
    default:
      throw new Error(`Unknown STORAGE_PROVIDER "${name}"`);
  }
}

/** Test hook: swap the provider (e.g. an in-memory one). */
export function setStorage(provider: StorageProvider | null) {
  instance = provider;
}

export const PUBLIC_FILES_PREFIX = "/files/";

export function publicUrlForKey(key: string): string {
  return `${PUBLIC_FILES_PREFIX}${key}`;
}

export function keyFromPublicUrl(url: string): string | null {
  return url.startsWith(PUBLIC_FILES_PREFIX) ? url.slice(PUBLIC_FILES_PREFIX.length) : null;
}

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ItemMetadata, ItemMetadataMap } from "../types/analysis.types.js";

interface RawDDragonItem {
    name?: string;
    gold?: { total?: number };
    from?: string[];
    into?: string[];
    tags?: string[];
    image?: { full?: string };
}

interface RawDDragonItemResponse {
    data?: Record<string, RawDDragonItem>;
}

export interface ItemMetadataResult {
    patch: string;
    items: ItemMetadataMap;
}

export interface ItemMetadataProviderDeps {
    fetchImpl: typeof fetch;
    readDiskCache: (patch: string) => Promise<string | null>;
    writeDiskCache: (patch: string, content: string) => Promise<void>;
    memoryCache: Map<string, ItemMetadataMap>;
    versionsCache: { value: string[] | null };
}

const DDRAGON_BASE = "https://ddragon.leagueoflegends.com";
const DEFAULT_MEMORY_CACHE = new Map<string, ItemMetadataMap>();
const DEFAULT_VERSIONS_CACHE: { value: string[] | null } = { value: null };

function getDiskCachePath(patch: string): string {
    return join("data", "ddragon", patch, "item.json");
}

async function defaultReadDiskCache(patch: string): Promise<string | null> {
    try {
        return await readFile(getDiskCachePath(patch), "utf8");
    } catch {
        return null;
    }
}

async function defaultWriteDiskCache(
    patch: string,
    content: string,
): Promise<void> {
    const filePath = getDiskCachePath(patch);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, content, "utf8");
}

/**
 * Extracts major.minor from a Riot match gameVersion (e.g. "16.23.840.6595" -> "16.23.1")
 * and matches against available Data Dragon versions when provided.
 */
export function resolveDDragonPatch(
    gameVersion: string,
    availableVersions?: string[],
): string {
    const parts = gameVersion.split(".");
    const major = parts[0];
    const minor = parts[1];

    if (!major || !minor) {
        return availableVersions?.[0] ?? "15.1.1";
    }

    const prefix = `${major}.${minor}.`;
    if (availableVersions && availableVersions.length > 0) {
        const exactMatch = availableVersions.find((v) => v.startsWith(prefix));
        if (exactMatch) {
            return exactMatch;
        }
        return availableVersions[0]!;
    }

    return `${major}.${minor}.1`;
}

export function parseDDragonItems(
    rawJson: string,
    patch: string,
): ItemMetadataMap {
    const parsed: RawDDragonItemResponse = JSON.parse(rawJson);
    const items = new Map<number, ItemMetadata>();

    if (!parsed.data) {
        return items;
    }

    for (const [idStr, entry] of Object.entries(parsed.data)) {
        const id = Number(idStr);
        if (!Number.isInteger(id)) continue;

        items.set(id, {
            id,
            name: entry.name ?? `Item ${id}`,
            goldTotal: entry.gold?.total ?? 0,
            from: (entry.from ?? [])
                .map(Number)
                .filter((n) => Number.isInteger(n)),
            into: (entry.into ?? [])
                .map(Number)
                .filter((n) => Number.isInteger(n)),
            tags: entry.tags ?? [],
            image: entry.image?.full ?? `${id}.png`,
            patch,
        });
    }

    return items;
}

async function getAvailableVersions(
    deps: ItemMetadataProviderDeps,
): Promise<string[] | undefined> {
    if (deps.versionsCache.value) {
        return deps.versionsCache.value;
    }

    try {
        const res = await deps.fetchImpl(`${DDRAGON_BASE}/api/versions.json`);
        if (!res.ok) return undefined;
        const versions = (await res.json()) as string[];
        if (Array.isArray(versions) && versions.length > 0) {
            deps.versionsCache.value = versions;
            return versions;
        }
    } catch {
        return undefined;
    }

    return undefined;
}

/**
 * Loads patch-specific item metadata using a two-tier immutable cache (memory -> disk -> Data Dragon).
 * Returns null gracefully if metadata cannot be loaded (e.g. offline without a local disk cache).
 */
export async function getItemMetadataForPatch(
    gameVersion: string,
    deps: ItemMetadataProviderDeps = {
        fetchImpl: fetch,
        readDiskCache: defaultReadDiskCache,
        writeDiskCache: defaultWriteDiskCache,
        memoryCache: DEFAULT_MEMORY_CACHE,
        versionsCache: DEFAULT_VERSIONS_CACHE,
    },
): Promise<ItemMetadataResult | null> {
    const candidatePatch = resolveDDragonPatch(gameVersion);

    const memHit = deps.memoryCache.get(candidatePatch);
    if (memHit) {
        return { patch: candidatePatch, items: memHit };
    }

    const diskHit = await deps.readDiskCache(candidatePatch);
    if (diskHit !== null) {
        try {
            const items = parseDDragonItems(diskHit, candidatePatch);
            deps.memoryCache.set(candidatePatch, items);
            return { patch: candidatePatch, items };
        } catch {
            // Fall through to network fetch if disk cache is corrupted.
        }
    }

    const versions = await getAvailableVersions(deps);
    const resolvedPatch = resolveDDragonPatch(gameVersion, versions);

    const resolvedMemHit = deps.memoryCache.get(resolvedPatch);
    if (resolvedMemHit) {
        return { patch: resolvedPatch, items: resolvedMemHit };
    }

    if (resolvedPatch !== candidatePatch) {
        const resolvedDiskHit = await deps.readDiskCache(resolvedPatch);
        if (resolvedDiskHit !== null) {
            try {
                const items = parseDDragonItems(resolvedDiskHit, resolvedPatch);
                deps.memoryCache.set(resolvedPatch, items);
                return { patch: resolvedPatch, items };
            } catch {
                // Fall through to network fetch.
            }
        }
    }

    try {
        const url = `${DDRAGON_BASE}/cdn/${encodeURIComponent(resolvedPatch)}/data/en_US/item.json`;
        const res = await deps.fetchImpl(url);
        if (!res.ok) {
            return null;
        }

        const rawJson = await res.text();
        const items = parseDDragonItems(rawJson, resolvedPatch);
        deps.memoryCache.set(resolvedPatch, items);

        try {
            await deps.writeDiskCache(resolvedPatch, rawJson);
        } catch {
            // Disk persistence is best-effort; memory cache still serves this process.
        }

        return { patch: resolvedPatch, items };
    } catch {
        return null;
    }
}

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ItemMetadata, ItemMetadataMap } from "../types/analysis.types.js";

export interface ItemMetadataResult {
    patch: string;
    items: ItemMetadataMap;
}

export interface VersionsCache {
    value: string[] | null;
    fetchedAt: number;
}

export interface ItemMetadataProviderDeps {
    fetchImpl: typeof fetch;
    readDiskCache: (patch: string) => Promise<string | null>;
    writeDiskCache: (patch: string, content: string) => Promise<void>;
    memoryCache: Map<string, ItemMetadataMap>;
    versionsCache: VersionsCache;
    inFlightRequests: Map<string, Promise<ItemMetadataResult | null>>;
    versionsTtlMs?: number;
    now?: () => number;
}

const DDRAGON_BASE = "https://ddragon.leagueoflegends.com";
const DEFAULT_VERSIONS_TTL_MS = 60 * 60 * 1000; // 1 hour
const DEFAULT_MEMORY_CACHE = new Map<string, ItemMetadataMap>();
const DEFAULT_VERSIONS_CACHE: VersionsCache = { value: null, fetchedAt: 0 };
const DEFAULT_IN_FLIGHT = new Map<string, Promise<ItemMetadataResult | null>>();

function getDiskCachePath(patch: string): string {
    return join("cache", "ddragon", patch, "item.json");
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNumericIdArray(value: unknown): number[] {
    if (!Array.isArray(value)) return [];
    return value.map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

function parseStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === "string");
}

/**
 * Extracts major.minor from a Riot match gameVersion (e.g. "16.23.840.6595" -> "16.23.1")
 * and matches strictly against available Data Dragon versions when provided.
 * Returns null if no patch-compatible version exists (never silently falls back to a different patch).
 */
export function resolveDDragonPatch(
    gameVersion: string,
    availableVersions?: string[],
): string | null {
    const parts = gameVersion.split(".");
    const major = parts[0];
    const minor = parts[1];

    if (!major || !minor || !/^\d+$/.test(major) || !/^\d+$/.test(minor)) {
        return null;
    }

    const prefix = `${major}.${minor}.`;
    if (availableVersions) {
        return availableVersions.find((v) => v.startsWith(prefix)) ?? null;
    }

    return `${major}.${minor}.1`;
}

/**
 * Validates and parses a Data Dragon item.json payload.
 * Throws if the payload is missing a valid non-empty `data` map so invalid responses are never cached.
 */
export function parseDDragonItems(
    rawJson: string,
    patch: string,
): ItemMetadataMap {
    const parsed: unknown = JSON.parse(rawJson);
    if (!isPlainRecord(parsed) || !isPlainRecord(parsed.data)) {
        throw new Error("Invalid Data Dragon item payload: missing data object");
    }

    const items = new Map<number, ItemMetadata>();

    for (const [idStr, rawEntry] of Object.entries(parsed.data)) {
        const id = Number(idStr);
        if (!Number.isInteger(id) || id <= 0 || !isPlainRecord(rawEntry)) {
            continue;
        }

        const name = rawEntry.name;
        const gold = rawEntry.gold;
        const goldTotal = isPlainRecord(gold) ? gold.total : undefined;
        if (
            typeof name !== "string" ||
            name.trim().length === 0 ||
            typeof goldTotal !== "number" ||
            !Number.isFinite(goldTotal) ||
            goldTotal < 0
        ) {
            continue;
        }

        const imageObj = rawEntry.image;
        const imageFull =
            isPlainRecord(imageObj) && typeof imageObj.full === "string"
                ? imageObj.full
                : `${id}.png`;

        items.set(id, {
            id,
            name,
            goldTotal,
            from: parseNumericIdArray(rawEntry.from),
            into: parseNumericIdArray(rawEntry.into),
            tags: parseStringArray(rawEntry.tags),
            image: imageFull,
            patch,
        });
    }

    if (items.size === 0) {
        throw new Error("Invalid Data Dragon item payload: no valid items found");
    }

    return items;
}

async function getAvailableVersions(
    deps: ItemMetadataProviderDeps,
): Promise<string[] | undefined> {
    const now = (deps.now ?? Date.now)();
    const ttlMs = deps.versionsTtlMs ?? DEFAULT_VERSIONS_TTL_MS;
    if (
        deps.versionsCache.value &&
        now - deps.versionsCache.fetchedAt < ttlMs
    ) {
        return deps.versionsCache.value;
    }

    try {
        const res = await deps.fetchImpl(`${DDRAGON_BASE}/api/versions.json`);
        if (!res.ok) return deps.versionsCache.value ?? undefined;
        const versions: unknown = await res.json();
        if (
            Array.isArray(versions) &&
            versions.length > 0 &&
            versions.every((v) => typeof v === "string")
        ) {
            deps.versionsCache.value = versions;
            deps.versionsCache.fetchedAt = now;
            return versions;
        }
    } catch {
        return deps.versionsCache.value ?? undefined;
    }

    return deps.versionsCache.value ?? undefined;
}

async function loadPatchMetadataUncached(
    gameVersion: string,
    candidatePatch: string,
    deps: ItemMetadataProviderDeps,
): Promise<ItemMetadataResult | null> {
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
    if (!resolvedPatch) {
        return null;
    }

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

/**
 * Loads patch-specific item metadata using a two-tier patch-keyed cache (memory -> disk -> Data Dragon)
 * exposing a ReadonlyMap contract, with single-flight request deduplication to prevent cache stampedes.
 * Returns null gracefully if a compatible patch is unavailable or cannot be validated.
 */
export async function getItemMetadataForPatch(
    gameVersion: string,
    deps: ItemMetadataProviderDeps = {
        fetchImpl: fetch,
        readDiskCache: defaultReadDiskCache,
        writeDiskCache: defaultWriteDiskCache,
        memoryCache: DEFAULT_MEMORY_CACHE,
        versionsCache: DEFAULT_VERSIONS_CACHE,
        inFlightRequests: DEFAULT_IN_FLIGHT,
    },
): Promise<ItemMetadataResult | null> {
    const candidatePatch = resolveDDragonPatch(gameVersion);
    if (!candidatePatch) {
        return null;
    }

    const memHit = deps.memoryCache.get(candidatePatch);
    if (memHit) {
        return { patch: candidatePatch, items: memHit };
    }

    const existingInFlight = deps.inFlightRequests.get(candidatePatch);
    if (existingInFlight) {
        return existingInFlight;
    }

    const requestPromise = loadPatchMetadataUncached(
        gameVersion,
        candidatePatch,
        deps,
    ).finally(() => {
        deps.inFlightRequests.delete(candidatePatch);
    });

    deps.inFlightRequests.set(candidatePatch, requestPromise);
    return requestPromise;
}

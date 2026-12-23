import { describe, expect, it, vi } from "vitest";
import {
    getItemMetadataForPatch,
    parseDDragonItems,
    resolveDDragonPatch,
} from "../../src/services/item-metadata.service.js";
import type { ItemMetadataMap } from "../../src/types/analysis.types.js";
import type { ItemMetadataResult } from "../../src/services/item-metadata.service.js";

const SAMPLE_DDRAGON_JSON = JSON.stringify({
    data: {
        "2503": {
            name: "Blackfire Torch",
            gold: { total: 2800 },
            from: ["3802", "2508"],
            into: [],
            tags: ["SpellDamage", "Mana"],
            image: { full: "2503.png" },
        },
    },
});

describe("resolveDDragonPatch", () => {
    it("matches major.minor against available Data Dragon versions", () => {
        expect(
            resolveDDragonPatch("16.23.840.6595", ["16.24.1", "16.23.1", "16.22.1"]),
        ).toBe("16.23.1");
    });

    it("returns null instead of falling back to a different patch when no compatible patch exists", () => {
        expect(
            resolveDDragonPatch("16.20.100.1", ["16.24.1", "16.23.1"]),
        ).toBeNull();
    });
});

describe("parseDDragonItems", () => {
    it("rejects payloads missing a valid non-empty data object", () => {
        expect(() => parseDDragonItems("{}", "16.23.1")).toThrow(
            "Invalid Data Dragon item payload",
        );
        expect(() => parseDDragonItems('{"data": {}}', "16.23.1")).toThrow(
            "no valid items found",
        );
    });
});

describe("getItemMetadataForPatch", () => {
    function createDeps(
        fetchImpl: typeof fetch,
        readDiskCache: (patch: string) => Promise<string | null> = vi.fn(
            async () => null,
        ),
        writeDiskCache: (patch: string, content: string) => Promise<void> = vi.fn(
            async () => {},
        ),
    ) {
        return {
            fetchImpl,
            readDiskCache,
            writeDiskCache,
            memoryCache: new Map<string, ItemMetadataMap>(),
            versionsCache: { value: null as string[] | null, fetchedAt: 0 },
            inFlightRequests: new Map<string, Promise<ItemMetadataResult | null>>(),
        };
    }

    it("serves from memory cache without disk or network access on repeat calls", async () => {
        const disk = new Map<string, string>();
        const fetchMock = vi.fn(async (input: string | URL | Request) => {
            const url = String(input);
            if (url.endsWith("/api/versions.json")) {
                return new Response(JSON.stringify(["16.23.1"]), { status: 200 });
            }
            return new Response(SAMPLE_DDRAGON_JSON, { status: 200 });
        });

        const deps = createDeps(
            fetchMock as unknown as typeof fetch,
            vi.fn(async (patch: string) => disk.get(patch) ?? null),
            vi.fn(async (patch: string, content: string) => {
                disk.set(patch, content);
            }),
        );

        const first = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(first?.patch).toBe("16.23.1");
        expect(first?.items.get(2503)?.name).toBe("Blackfire Torch");
        expect(deps.writeDiskCache).toHaveBeenCalledTimes(1);

        const second = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(second?.items.get(2503)?.goldTotal).toBe(2800);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("deduplicates concurrent requests for the same uncached patch (single-flight)", async () => {
        let itemFetchCount = 0;
        const fetchMock = vi.fn(async (input: string | URL | Request) => {
            const url = String(input);
            if (url.endsWith("/api/versions.json")) {
                return new Response(JSON.stringify(["16.23.1"]), { status: 200 });
            }
            itemFetchCount++;
            return new Response(SAMPLE_DDRAGON_JSON, { status: 200 });
        });

        const deps = createDeps(fetchMock as unknown as typeof fetch);

        const [a, b] = await Promise.all([
            getItemMetadataForPatch("16.23.840.6595", deps),
            getItemMetadataForPatch("16.23.840.6595", deps),
        ]);

        expect(a?.patch).toBe("16.23.1");
        expect(b?.patch).toBe("16.23.1");
        expect(itemFetchCount).toBe(1);
    });

    it("returns null and does not cache when Data Dragon payload is invalid", async () => {
        const fetchMock = vi.fn(async (input: string | URL | Request) => {
            const url = String(input);
            if (url.endsWith("/api/versions.json")) {
                return new Response(JSON.stringify(["16.23.1"]), { status: 200 });
            }
            return new Response("{}", { status: 200 });
        });

        const deps = createDeps(fetchMock as unknown as typeof fetch);
        const result = await getItemMetadataForPatch("16.23.840.6595", deps);

        expect(result).toBeNull();
        expect(deps.memoryCache.size).toBe(0);
        expect(deps.writeDiskCache).not.toHaveBeenCalled();
    });

    it("loads from disk cache offline without calling fetch", async () => {
        const fetchMock = vi.fn();
        const deps = createDeps(
            fetchMock as unknown as typeof fetch,
            vi.fn(async () => SAMPLE_DDRAGON_JSON),
        );

        const result = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(result?.items.get(2503)?.name).toBe("Blackfire Torch");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns null gracefully when offline and no disk cache exists", async () => {
        const deps = createDeps(
            vi.fn(async () => {
                throw new Error("Network down");
            }) as unknown as typeof fetch,
        );

        const result = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(result).toBeNull();
    });

    it("refreshes versions.json after the versions cache TTL expires", async () => {
        let currentTime = 1_000_000;
        let versionsCalls = 0;
        const fetchMock = vi.fn(async (input: string | URL | Request) => {
            const url = String(input);
            if (url.endsWith("/api/versions.json")) {
                versionsCalls++;
                const list = versionsCalls === 1 ? ["16.23.1"] : ["16.24.1", "16.23.1"];
                return new Response(JSON.stringify(list), { status: 200 });
            }
            return new Response(SAMPLE_DDRAGON_JSON, { status: 200 });
        });

        const deps = {
            ...createDeps(fetchMock as unknown as typeof fetch),
            versionsTtlMs: 1000,
            now: () => currentTime,
        };

        // Patch 16.24 not published yet at t=1_000_000
        expect(await getItemMetadataForPatch("16.24.100.1", deps)).toBeNull();
        expect(versionsCalls).toBe(1);

        // Advance clock past TTL -> versions.json refreshes and discovers 16.24.1
        currentTime += 2000;
        const refreshed = await getItemMetadataForPatch("16.24.100.1", deps);
        expect(refreshed?.patch).toBe("16.24.1");
        expect(versionsCalls).toBe(2);
    });
});

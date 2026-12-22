import { describe, expect, it, vi } from "vitest";
import {
    getItemMetadataForPatch,
    resolveDDragonPatch,
} from "../../src/services/item-metadata.service.js";
import type { ItemMetadataMap } from "../../src/types/analysis.types.js";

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

    it("falls back to latest available version when patch is not published yet", () => {
        expect(
            resolveDDragonPatch("16.25.100.1", ["16.24.1", "16.23.1"]),
        ).toBe("16.24.1");
    });
});

describe("getItemMetadataForPatch", () => {
    it("serves from memory cache without disk or network access on repeat calls", async () => {
        const memoryCache = new Map<string, ItemMetadataMap>();
        const disk = new Map<string, string>();
        const fetchMock = vi.fn(async (input: string | URL | Request) => {
            const url = String(input);
            if (url.endsWith("/api/versions.json")) {
                return new Response(JSON.stringify(["16.23.1"]), { status: 200 });
            }
            return new Response(SAMPLE_DDRAGON_JSON, { status: 200 });
        });

        const deps = {
            fetchImpl: fetchMock as unknown as typeof fetch,
            readDiskCache: vi.fn(async (patch: string) => disk.get(patch) ?? null),
            writeDiskCache: vi.fn(async (patch: string, content: string) => {
                disk.set(patch, content);
            }),
            memoryCache,
            versionsCache: { value: null as string[] | null },
        };

        const first = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(first?.patch).toBe("16.23.1");
        expect(first?.items.get(2503)?.name).toBe("Blackfire Torch");
        expect(deps.writeDiskCache).toHaveBeenCalledTimes(1);

        const second = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(second?.items.get(2503)?.goldTotal).toBe(2800);
        expect(fetchMock).toHaveBeenCalledTimes(2); // versions.json + item.json only once
    });

    it("loads from disk cache offline without calling fetch", async () => {
        const fetchMock = vi.fn();
        const deps = {
            fetchImpl: fetchMock as unknown as typeof fetch,
            readDiskCache: vi.fn(async () => SAMPLE_DDRAGON_JSON),
            writeDiskCache: vi.fn(async () => {}),
            memoryCache: new Map<string, ItemMetadataMap>(),
            versionsCache: { value: null as string[] | null },
        };

        const result = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(result?.items.get(2503)?.name).toBe("Blackfire Torch");
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns null gracefully when offline and no disk cache exists", async () => {
        const deps = {
            fetchImpl: vi.fn(async () => {
                throw new Error("Network down");
            }) as unknown as typeof fetch,
            readDiskCache: vi.fn(async () => null),
            writeDiskCache: vi.fn(async () => {}),
            memoryCache: new Map<string, ItemMetadataMap>(),
            versionsCache: { value: null as string[] | null },
        };

        const result = await getItemMetadataForPatch("16.23.840.6595", deps);
        expect(result).toBeNull();
    });
});

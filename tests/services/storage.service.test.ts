import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listStoredMatches } from "../../src/services/storage.service.js";

describe("listStoredMatches", () => {
    let tempDir: string | null = null;

    afterEach(async () => {
        if (tempDir) {
            await rm(tempDir, { recursive: true, force: true });
            tempDir = null;
        }
    });

    it("returns only directories containing both match.json and timeline.json", async () => {
        tempDir = await mkdtemp(join(tmpdir(), "riftcoach-storage-"));

        // Valid match directory
        await mkdir(join(tempDir, "EUW1_1001"), { recursive: true });
        await writeFile(join(tempDir, "EUW1_1001", "match.json"), "{}");
        await writeFile(join(tempDir, "EUW1_1001", "timeline.json"), "{}");

        // Incomplete match directory (missing timeline.json)
        await mkdir(join(tempDir, "EUW1_INCOMPLETE"), { recursive: true });
        await writeFile(join(tempDir, "EUW1_INCOMPLETE", "match.json"), "{}");

        // Unrelated cache directory
        await mkdir(join(tempDir, "ddragon", "16.23.1"), { recursive: true });
        await writeFile(join(tempDir, "ddragon", "16.23.1", "item.json"), "{}");

        // Plain file at root
        await writeFile(join(tempDir, "notes.txt"), "hello");

        const matches = await listStoredMatches(tempDir);
        expect(matches).toEqual(["EUW1_1001"]);
    });
});

import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type {
    MatchDetails,
    MatchTimeline,
    StoredMatch,
} from "../types/riot.types.js";

export async function loadMatch(matchId: string): Promise<StoredMatch> {
    const matchStorage = join("data", matchId);
    const matchDetailsPath = join(matchStorage, "match.json");
    const matchTimelinePath = join(matchStorage, "timeline.json");

    const [matchDetailsContent, matchTimelineContent] = await Promise.all([
        readFile(matchDetailsPath, "utf8"),
        readFile(matchTimelinePath, "utf8"),
    ]);

    const parsedDetailsContent: MatchDetails = JSON.parse(matchDetailsContent);
    const parsedTimelineContent: MatchTimeline =
        JSON.parse(matchTimelineContent);

    return {
        match: parsedDetailsContent,
        timeline: parsedTimelineContent,
    };
}

async function isValidMatchDirectory(
    baseDir: string,
    matchId: string,
): Promise<boolean> {
    try {
        await Promise.all([
            access(join(baseDir, matchId, "match.json")),
            access(join(baseDir, matchId, "timeline.json")),
        ]);
        return true;
    } catch {
        return false;
    }
}

export async function listStoredMatches(
    baseDir: string = "data",
): Promise<string[]> {
    try {
        const entries = await readdir(baseDir, { withFileTypes: true });
        const candidateDirs = entries
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name);

        const validity = await Promise.all(
            candidateDirs.map(async (dir) => ({
                dir,
                valid: await isValidMatchDirectory(baseDir, dir),
            })),
        );

        return validity
            .filter((entry) => entry.valid)
            .map((entry) => entry.dir)
            .sort();
    } catch {
        return [];
    }
}

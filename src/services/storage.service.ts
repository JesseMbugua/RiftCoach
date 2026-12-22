import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type {
    MatchDetails,
    MatchTimeline,
    StoredMatch,
} from "../types/riot.types.js";

// import { readFile } from "node:fs/promises";
// const content = await readFile("example.json", "utf8");

// const content = '{"champion":"Garen","kills":7}';
// const player = JSON.parse(content);

// console.log(player.champion); // Garen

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

export async function listStoredMatches(): Promise<string[]> {
    try {
        const entries = await readdir("data", { withFileTypes: true });
        return entries
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .sort();
    } catch {
        return [];
    }
}

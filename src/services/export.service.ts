import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MatchDetails, MatchTimeline } from "../types/riot.types.js";

// await mkdir("data", { recursive: true });
// const json = JSON.stringify(data, null, 2);
// await writeFile("data/example.json", json, "utf8");
// const filePath = join("data", "example.json");

export async function exportMatch(
    match: MatchDetails,
    timeline: MatchTimeline,
): Promise<void> {
    const { matchId } = match.metadata;

    const matchStorage = join("data", matchId);
    await mkdir(matchStorage, { recursive: true });
    const matchJson = JSON.stringify(match, null, 2);
    const timelineJson = JSON.stringify(timeline, null, 2);

    const FilePathMatchDetails = join(matchStorage, "match.json");
    await writeFile(FilePathMatchDetails, matchJson, "utf8");
    const FIlePathMatchTimeline = join(matchStorage, "timeline.json");
    await writeFile(FIlePathMatchTimeline, timelineJson, "utf8");
}

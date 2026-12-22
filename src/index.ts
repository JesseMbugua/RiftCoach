import { loadMatch } from "./services/storage.service.js";
import {
    analyzeLaneDifferential,
    analyzePlayerDeaths,
    findPlayer,
    findPlayerByRiotId,
} from "./services/analysis.service.js";
import type { MatchDetails, Participant } from "./types/riot.types.js";

function resolveTargetPlayer(
    match: MatchDetails,
    playerIdentifier: string,
): Participant {
    if (playerIdentifier.includes("#")) {
        const [gameName, tagLine, ...extra] = playerIdentifier.split("#");
        if (!gameName?.trim() || !tagLine?.trim() || extra.length > 0) {
            throw new Error(
                `Invalid Riot ID format "${playerIdentifier}". Expected "gameName#tagLine".`,
            );
        }
        return findPlayerByRiotId(match, gameName, tagLine);
    }

    return findPlayer(match, playerIdentifier);
}

async function main() {
    const [, , matchId, playerIdentifier, mode = "lane"] = process.argv;

    if (!matchId || !playerIdentifier) {
        console.error(
            "Usage: npm start -- <matchId> <puuid | gameName#tagLine> [lane | deaths]",
        );
        process.exitCode = 1;
        return;
    }

    const stored = await loadMatch(matchId);
    const targetPlayer = resolveTargetPlayer(stored.match, playerIdentifier);

    if (mode === "deaths") {
        const deaths = analyzePlayerDeaths(
            stored.match,
            stored.timeline,
            targetPlayer.puuid,
        );

        console.log(
            `Death analysis for ${targetPlayer.riotIdGameName}#${targetPlayer.riotIdTagline} (${targetPlayer.championName}) in ${stored.match.metadata.matchId}:`,
        );
        console.log(JSON.stringify(deaths, null, 2));
        return;
    }

    if (mode === "lane") {
        const report = analyzeLaneDifferential(
            stored.match,
            stored.timeline,
            targetPlayer.puuid,
        );

        console.log(
            `Lane differential for ${targetPlayer.riotIdGameName}#${targetPlayer.riotIdTagline} (${report.player} vs ${report.opponent}, ${report.teamPosition}) in ${report.matchId}:`,
        );
        console.log(JSON.stringify(report, null, 2));
        return;
    }

    console.error(`Unknown analysis mode "${mode}". Expected "lane" or "deaths".`);
    process.exitCode = 1;
}

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});

import { loadMatch } from "./services/storage.service.js";
import {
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
    const [, , matchId, playerIdentifier] = process.argv;

    if (!matchId || !playerIdentifier) {
        console.error(
            "Usage: npm start -- <matchId> <puuid | gameName#tagLine>",
        );
        process.exitCode = 1;
        return;
    }

    const stored = await loadMatch(matchId);
    const targetPlayer = resolveTargetPlayer(stored.match, playerIdentifier);
    const deaths = analyzePlayerDeaths(
        stored.match,
        stored.timeline,
        targetPlayer.puuid,
    );

    console.log(
        `Death analysis for ${targetPlayer.riotIdGameName}#${targetPlayer.riotIdTagline} (${targetPlayer.championName}) in ${stored.match.metadata.matchId}:`,
    );
    console.log(JSON.stringify(deaths, null, 2));
}

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});

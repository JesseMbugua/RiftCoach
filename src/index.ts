import { config } from "./config.js";
import {
    getAccount,
    getMatchIds,
    getMatchStats,
    getMatchTimeline,
} from "./services/riot.service.js";
import { exportMatch } from "./services/export.service.js";
import { loadMatch } from "./services/storage.service.js";
import { analyzePlayerDeaths } from "./services/analysis.service.js";

// async function main() {
//     for (const account of config.accounts) {
//         const result = await getAccount(account.gameName, account.tagLine);

//         const matchIds = await getMatchIds(result.puuid);

//         const latestMatchId = matchIds[0];

//         if (!latestMatchId) {
//             continue;
//         }

//         const match = await getMatchStats(latestMatchId);

//         const player = match.info.participants.find(
//             (participant) => participant.puuid === result.puuid,
//         );

//         const timeline = await getMatchTimeline(latestMatchId);
//         await exportMatch(match, timeline);

//         console.log(`Exported match: ${latestMatchId}`);
//         console.log(result.gameName);
//         console.log("Total frames:", timeline.info.frames.length);
//         console.log("Frame interval:", timeline.info.frameInterval);
//     }
// }

async function main() {
    const stored = await loadMatch("EUW1_8053663801");
    const targetPlayer = stored.match.info.participants[0];

    if (!targetPlayer) {
        throw new Error("No participants found in match");
    }

    const deaths = analyzePlayerDeaths(
        stored.match,
        stored.timeline,
        targetPlayer.puuid,
    );

    console.log(
        `Death analysis for ${targetPlayer.riotIdGameName} (${targetPlayer.championName}) in ${stored.match.metadata.matchId}:`,
    );
    console.log(JSON.stringify(deaths, null, 2));
}

main().catch(console.error);

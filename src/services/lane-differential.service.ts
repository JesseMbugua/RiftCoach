import type {
    LaneDifferentialFrame,
    LaneDifferentialReport,
    MetricComparison,
} from "../types/analysis.types.js";
import type {
    MatchDetails,
    MatchTimeline,
    ParticipantFrame,
} from "../types/riot.types.js";
import { formatGameTime } from "../utils/time.utils.js";
import { findLaneOpponent, findPlayer } from "./player.service.js";

function compareMetric(playerValue: number, opponentValue: number): MetricComparison {
    return {
        player: playerValue,
        opponent: opponentValue,
        difference: playerValue - opponentValue,
    };
}

function getTotalCs(frame: ParticipantFrame): number {
    return frame.minionsKilled + frame.jungleMinionsKilled;
}

/**
 * Produces a chronological time-series comparison of gold, currentGold, XP, and CS
 * between the target player and their lane opponent across all usable timeline frames.
 *
 * Time complexity:
 * - O(P + F) when timeline frames are already in chronological order (standard Riot API output),
 *   where P is the number of participants and F is the number of timeline frames.
 * - O(P + F log F) worst-case if input frames arrive out of order and require sorting.
 *
 * Space complexity:
 * - O(F) auxiliary space for the returned frames array (original match and timeline are never mutated).
 */
export function analyzeLaneDifferential(
    match: MatchDetails,
    timeline: MatchTimeline,
    puuid: string,
): LaneDifferentialReport {
    if (match.metadata.matchId !== timeline.metadata.matchId) {
        throw new Error(
            `Match ID mismatch: match (${match.metadata.matchId}) does not match timeline (${timeline.metadata.matchId})`,
        );
    }

    const player = findPlayer(match, puuid);
    const opponent = findLaneOpponent(match, player);

    const playerKey = String(player.participantId);
    const opponentKey = String(opponent.participantId);

    const frames: LaneDifferentialFrame[] = [];
    let isChronological = true;
    let previousTimestamp: number | null = null;

    for (const frame of timeline.info.frames) {
        const playerFrame = frame.participantFrames[playerKey];
        const opponentFrame = frame.participantFrames[opponentKey];

        if (!playerFrame || !opponentFrame) {
            continue;
        }

        if (previousTimestamp !== null && frame.timestamp < previousTimestamp) {
            isChronological = false;
        }
        previousTimestamp = frame.timestamp;

        frames.push({
            timestamp: frame.timestamp,
            gameTime: formatGameTime(frame.timestamp),
            gold: compareMetric(playerFrame.totalGold, opponentFrame.totalGold),
            currentGold: compareMetric(
                playerFrame.currentGold,
                opponentFrame.currentGold,
            ),
            xp: compareMetric(playerFrame.xp, opponentFrame.xp),
            cs: compareMetric(
                getTotalCs(playerFrame),
                getTotalCs(opponentFrame),
            ),
        });
    }

    if (!isChronological) {
        frames.sort((a, b) => a.timestamp - b.timestamp);
    }

    return {
        matchId: match.metadata.matchId,
        teamPosition: player.teamPosition,
        player: player.championName,
        opponent: opponent.championName,
        frames,
    };
}

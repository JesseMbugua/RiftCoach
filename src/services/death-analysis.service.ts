import type { PlayerDeath } from "../types/analysis.types.js";
import type {
    MatchDetails,
    MatchTimeline,
    TimelineEvent,
} from "../types/riot.types.js";
import { formatGameTime } from "../utils/time.utils.js";
import { findPlayer } from "./player.service.js";

/**
 * Checks whether a timeline event represents a death of the target participant.
 * Time complexity: O(1).
 */
function isTargetPlayerDeath(
    event: TimelineEvent,
    targetParticipantId: number,
): boolean {
    return (
        event.type === "CHAMPION_KILL" && event.victimId === targetParticipantId
    );
}

/**
 * Extracts a chronologically ordered report of every death experienced by the target player.
 * Time complexity: O(P + E + D log D), where P is the participant count, E is the total number
 * of timeline events across all frames, and D is the number of deaths for the target player.
 */
export function analyzePlayerDeaths(
    match: MatchDetails,
    timeline: MatchTimeline,
    puuid: string,
): PlayerDeath[] {
    if (match.metadata.matchId !== timeline.metadata.matchId) {
        throw new Error(
            `Match ID mismatch: match (${match.metadata.matchId}) does not match timeline (${timeline.metadata.matchId})`,
        );
    }

    const targetPlayer = findPlayer(match, puuid);

    const championByParticipantId = new Map<number, string>(
        match.info.participants.map((participant) => [
            participant.participantId,
            participant.championName,
        ]),
    );

    const deaths: PlayerDeath[] = [];

    for (const frame of timeline.info.frames) {
        for (const event of frame.events) {
            if (!isTargetPlayerDeath(event, targetPlayer.participantId)) {
                continue;
            }

            const killer =
                event.killerId !== undefined
                    ? (championByParticipantId.get(event.killerId) ?? null)
                    : null;

            const assists = (event.assistingParticipantIds ?? [])
                .map((participantId) =>
                    championByParticipantId.get(participantId),
                )
                .filter((champion): champion is string => champion !== undefined);

            const position = event.position
                ? { x: event.position.x, y: event.position.y }
                : null;

            deaths.push({
                timestamp: event.timestamp,
                gameTime: formatGameTime(event.timestamp),
                victim: targetPlayer.championName,
                killer,
                assists,
                position,
            });
        }
    }

    deaths.sort((a, b) => a.timestamp - b.timestamp);

    return deaths;
}

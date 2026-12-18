import type { PlayerDeath } from "../types/analysis.types.js";
import type {
    MatchDetails,
    MatchTimeline,
    TimelineEvent,
} from "../types/riot.types.js";
import { formatGameTime } from "../utils/time.utils.js";

function isTargetPlayerDeath(
    event: TimelineEvent,
    targetParticipantId: number,
): boolean {
    return (
        event.type === "CHAMPION_KILL" && event.victimId === targetParticipantId
    );
}

export function analyzePlayerDeaths(
    match: MatchDetails,
    timeline: MatchTimeline,
    puuid: string,
): PlayerDeath[] {
    const targetPlayer = match.info.participants.find(
        (participant) => participant.puuid === puuid,
    );

    if (!targetPlayer) {
        throw new Error(
            `Missing player with puuid ${puuid} and matchId ${match.metadata.matchId}`,
        );
    }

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

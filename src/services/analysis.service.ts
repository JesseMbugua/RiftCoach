import type { MatchDetails, Participant } from "../types/riot.types.js";

export function findPlayer(match: MatchDetails, puuid: string): Participant {
    const player = match.info.participants.find(
        (participant) => participant.puuid === puuid,
    );
    if (!player) {
        throw new Error(
            `Missing player with puuid ${puuid} and matchId ${match.metadata.matchId}`,
        );
    }
    return player;
}

export function findLaneOpponent(
    match: MatchDetails,
    player: Participant,
): Participant {
    if (!player.teamPosition) {
        throw new Error(`Missing team position for player ${player.puuid}`);
    }
    const opponent = match.info.participants.find(
        (p) =>
            p.teamId !== player.teamId &&
            p.teamPosition === player.teamPosition,
    );

    if (!opponent) {
        throw new Error(
            `Missing opponent in team position ${player.teamPosition} and match Id ${match.metadata.matchId}`,
        );
    }
    return opponent;
}

export { analyzePlayerDeaths } from "./death-analysis.service.js";
export type { PlayerDeath } from "../types/analysis.types.js";

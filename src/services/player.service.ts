import type { MatchDetails, Participant } from "../types/riot.types.js";

/**
 * Finds a participant in a match by PUUID.
 * Time complexity: O(P), where P is the number of participants in the match (10 in standard games).
 */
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

/**
 * Finds a participant in a match by Riot ID (gameName#tagLine), case-insensitively.
 * Time complexity: O(P), where P is the number of participants in the match.
 */
export function findPlayerByRiotId(
    match: MatchDetails,
    gameName: string,
    tagLine: string,
): Participant {
    const normalizedName = gameName.trim().toLowerCase();
    const normalizedTag = tagLine.trim().toLowerCase();

    const player = match.info.participants.find(
        (participant) =>
            participant.riotIdGameName.toLowerCase() === normalizedName &&
            participant.riotIdTagline.toLowerCase() === normalizedTag,
    );

    if (!player) {
        throw new Error(
            `Missing player with Riot ID ${gameName}#${tagLine} in matchId ${match.metadata.matchId}`,
        );
    }

    return player;
}

/**
 * Finds the opposing participant playing the same team position as the given player.
 * Time complexity: O(P), where P is the number of participants in the match.
 */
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

import type { MatchDetails, Participant } from "../types/riot.types.js";

export class PlayerNotFoundError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "PlayerNotFoundError";
    }
}

export class InvalidPlayerIdentifierError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "InvalidPlayerIdentifierError";
    }
}

export function findPlayer(match: MatchDetails, puuid: string): Participant {
    const player = match.info.participants.find(
        (participant) => participant.puuid === puuid,
    );
    if (!player) {
        throw new PlayerNotFoundError(
            `Missing player with puuid ${puuid} and matchId ${match.metadata.matchId}`,
        );
    }
    return player;
}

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
        throw new PlayerNotFoundError(
            `Missing player with Riot ID ${gameName}#${tagLine} in matchId ${match.metadata.matchId}`,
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

export function resolvePlayerIdentifier(
    match: MatchDetails,
    identifier: string,
): Participant {
    if (identifier.includes("#")) {
        const [gameName, tagLine, ...extra] = identifier.split("#");
        if (!gameName?.trim() || !tagLine?.trim() || extra.length > 0) {
            throw new InvalidPlayerIdentifierError(
                `Invalid Riot ID format "${identifier}". Expected "gameName#tagLine".`,
            );
        }
        return findPlayerByRiotId(match, gameName, tagLine);
    }

    return findPlayer(match, identifier);
}

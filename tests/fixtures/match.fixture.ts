import type { Participant, MatchDetails } from "../../src/types/riot.types.js";

export function createParticipant(
    overrides: Partial<Participant> = {},
): Participant {
    return {
        puuid: "test-puuid-1",
        participantId: 1,
        riotIdGameName: "TestPlayer",
        riotIdTagline: "EUW",
        championName: "Ahri",
        kills: 5,
        deaths: 3,
        assists: 7,
        totalMinionsKilled: 180,
        neutralMinionsKilled: 12,
        goldEarned: 11500,
        totalDamageDealtToChampions: 22000,
        teamPosition: "MIDDLE",
        teamId: 100,
        win: true,
        item0: 6655,
        item1: 3020,
        item2: 3089,
        item3: 0,
        item4: 0,
        item5: 0,
        item6: 3340,
        ...overrides,
    };
}

export function createMatch(participants: Participant[] = []): MatchDetails {
    return {
        metadata: {
            matchId: "TEST_MATCH_1",
            participants: participants.map((p) => p.puuid),
        },
        info: {
            gameDuration: 1800,
            gameVersion: "15.1.1",
            queueId: 420,
            participants,
        },
    };
}

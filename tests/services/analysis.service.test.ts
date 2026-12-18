import { describe, expect, it } from "vitest";
import {
    findLaneOpponent,
    findPlayer,
    findPlayerByRiotId,
} from "../../src/services/analysis.service.js";
import { createMatch, createParticipant } from "../fixtures/match.fixture.js";

describe("findPlayer", () => {
    it("returns the matching participant when the supplied PUUID exists", () => {
        const player1 = createParticipant({ puuid: "player-1", participantId: 1 });
        const player2 = createParticipant({ puuid: "player-2", participantId: 2 });
        const match = createMatch([player1, player2]);

        expect(findPlayer(match, "player-2")).toEqual(player2);
    });

    it("throws when the supplied PUUID does not exist", () => {
        const match = createMatch([createParticipant({ puuid: "player-1" })]);

        expect(() => findPlayer(match, "unknown-puuid")).toThrow(
            "Missing player with puuid unknown-puuid",
        );
    });
});

describe("findPlayerByRiotId", () => {
    it("returns the matching participant case-insensitively", () => {
        const player = createParticipant({
            puuid: "player-1",
            riotIdGameName: "Groten",
            riotIdTagline: "EUW",
        });
        const match = createMatch([player]);

        expect(findPlayerByRiotId(match, "groten", "euw")).toEqual(player);
    });

    it("throws when the supplied Riot ID does not exist", () => {
        const match = createMatch([
            createParticipant({
                riotIdGameName: "Groten",
                riotIdTagline: "EUW",
            }),
        ]);

        expect(() => findPlayerByRiotId(match, "Nobody", "NA1")).toThrow(
            "Missing player with Riot ID Nobody#NA1",
        );
    });
});

describe("findLaneOpponent", () => {
    it("returns an enemy playing the same position", () => {
        const player = createParticipant({
            puuid: "player-1",
            participantId: 1,
            teamId: 100,
            teamPosition: "MIDDLE",
        });
        const enemyTop = createParticipant({
            puuid: "enemy-top",
            participantId: 6,
            teamId: 200,
            teamPosition: "TOP",
        });
        const enemyMid = createParticipant({
            puuid: "enemy-mid",
            participantId: 7,
            teamId: 200,
            teamPosition: "MIDDLE",
        });
        const match = createMatch([player, enemyTop, enemyMid]);

        expect(findLaneOpponent(match, player)).toEqual(enemyMid);
    });

    it("ignores a teammate playing the same position", () => {
        const player = createParticipant({
            puuid: "player-1",
            participantId: 1,
            teamId: 100,
            teamPosition: "MIDDLE",
        });
        const teammateSamePos = createParticipant({
            puuid: "teammate-mid",
            participantId: 2,
            teamId: 100,
            teamPosition: "MIDDLE",
        });
        const enemyMid = createParticipant({
            puuid: "enemy-mid",
            participantId: 7,
            teamId: 200,
            teamPosition: "MIDDLE",
        });
        const match = createMatch([player, teammateSamePos, enemyMid]);

        expect(findLaneOpponent(match, player)).toEqual(enemyMid);
    });

    it("throws when the player's teamPosition is empty", () => {
        const player = createParticipant({
            puuid: "player-1",
            participantId: 1,
            teamId: 100,
            teamPosition: "",
        });
        const enemy = createParticipant({
            puuid: "enemy-1",
            participantId: 6,
            teamId: 200,
            teamPosition: "",
        });
        const match = createMatch([player, enemy]);

        expect(() => findLaneOpponent(match, player)).toThrow(
            "Missing team position for player player-1",
        );
    });

    it("throws when no enemy plays the same position", () => {
        const player = createParticipant({
            puuid: "player-1",
            participantId: 1,
            teamId: 100,
            teamPosition: "MIDDLE",
        });
        const enemyTop = createParticipant({
            puuid: "enemy-top",
            participantId: 6,
            teamId: 200,
            teamPosition: "TOP",
        });
        const match = createMatch([player, enemyTop]);

        expect(() => findLaneOpponent(match, player)).toThrow(
            "Missing opponent in team position MIDDLE",
        );
    });
});

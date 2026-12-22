import { describe, expect, it } from "vitest";
import { analyzeLaneDifferential } from "../../src/services/analysis.service.js";
import { createMatch, createParticipant } from "../fixtures/match.fixture.js";
import {
    createParticipantFrame,
    createTimeline,
    createTimelineFrame,
} from "../fixtures/timeline.fixture.js";

function createLaneMatch() {
    const player = createParticipant({
        puuid: "puuid-shen",
        participantId: 1,
        championName: "Shen",
        teamId: 100,
        teamPosition: "TOP",
    });
    const allyJungle = createParticipant({
        puuid: "puuid-volibear",
        participantId: 2,
        championName: "Volibear",
        teamId: 100,
        teamPosition: "JUNGLE",
    });
    const opponent = createParticipant({
        puuid: "puuid-gp",
        participantId: 6,
        championName: "Gangplank",
        teamId: 200,
        teamPosition: "TOP",
    });
    const enemyJungle = createParticipant({
        puuid: "puuid-quinn",
        participantId: 7,
        championName: "Quinn",
        teamId: 200,
        teamPosition: "JUNGLE",
    });

    return {
        player,
        opponent,
        match: createMatch([player, allyJungle, opponent, enemyJungle]),
    };
}

describe("analyzeLaneDifferential", () => {
    it("calculates positive, negative, and zero differentials with correct signs and report metadata", () => {
        const { match } = createLaneMatch();
        const timeline = createTimeline([
            createTimelineFrame([], 0, {
                "1": createParticipantFrame({
                    participantId: 1,
                    totalGold: 500,
                    currentGold: 500,
                    xp: 0,
                    minionsKilled: 0,
                    jungleMinionsKilled: 0,
                }),
                "6": createParticipantFrame({
                    participantId: 6,
                    totalGold: 500,
                    currentGold: 500,
                    xp: 0,
                    minionsKilled: 0,
                    jungleMinionsKilled: 0,
                }),
            }),
            createTimelineFrame([], 300000, {
                "1": createParticipantFrame({
                    participantId: 1,
                    totalGold: 2400,
                    currentGold: 300,
                    xp: 2200,
                    minionsKilled: 34,
                    jungleMinionsKilled: 4,
                }),
                "6": createParticipantFrame({
                    participantId: 6,
                    totalGold: 2000,
                    currentGold: 900,
                    xp: 1950,
                    minionsKilled: 30,
                    jungleMinionsKilled: 0,
                }),
            }),
            createTimelineFrame([], 600000, {
                "1": createParticipantFrame({
                    participantId: 1,
                    totalGold: 4000,
                    currentGold: 600,
                    xp: 4500,
                    minionsKilled: 61,
                    jungleMinionsKilled: 4,
                }),
                "6": createParticipantFrame({
                    participantId: 6,
                    totalGold: 5100,
                    currentGold: 250,
                    xp: 5200,
                    minionsKilled: 78,
                    jungleMinionsKilled: 4,
                }),
            }),
        ]);

        const report = analyzeLaneDifferential(match, timeline, "puuid-shen");

        expect(report).toEqual({
            matchId: "TEST_MATCH_1",
            teamPosition: "TOP",
            player: "Shen",
            opponent: "Gangplank",
            frames: [
                {
                    timestamp: 0,
                    gameTime: "00:00",
                    gold: { player: 500, opponent: 500, difference: 0 },
                    currentGold: { player: 500, opponent: 500, difference: 0 },
                    xp: { player: 0, opponent: 0, difference: 0 },
                    cs: { player: 0, opponent: 0, difference: 0 },
                },
                {
                    timestamp: 300000,
                    gameTime: "05:00",
                    gold: { player: 2400, opponent: 2000, difference: 400 },
                    currentGold: { player: 300, opponent: 900, difference: -600 },
                    xp: { player: 2200, opponent: 1950, difference: 250 },
                    cs: { player: 38, opponent: 30, difference: 8 },
                },
                {
                    timestamp: 600000,
                    gameTime: "10:00",
                    gold: { player: 4000, opponent: 5100, difference: -1100 },
                    currentGold: { player: 600, opponent: 250, difference: 350 },
                    xp: { player: 4500, opponent: 5200, difference: -700 },
                    cs: { player: 65, opponent: 82, difference: -17 },
                },
            ],
        });
    });

    it("includes jungleMinionsKilled in CS calculation (critical for junglers)", () => {
        const { match } = createLaneMatch();
        const timeline = createTimeline([
            createTimelineFrame([], 600000, {
                "2": createParticipantFrame({
                    participantId: 2,
                    totalGold: 3800,
                    currentGold: 400,
                    xp: 4100,
                    minionsKilled: 6,
                    jungleMinionsKilled: 58,
                }),
                "7": createParticipantFrame({
                    participantId: 7,
                    totalGold: 3600,
                    currentGold: 500,
                    xp: 3900,
                    minionsKilled: 4,
                    jungleMinionsKilled: 48,
                }),
            }),
        ]);

        const report = analyzeLaneDifferential(
            match,
            timeline,
            "puuid-volibear",
        );

        expect(report.player).toBe("Volibear");
        expect(report.opponent).toBe("Quinn");
        expect(report.frames[0]?.cs).toEqual({
            player: 64,
            opponent: 52,
            difference: 12,
        });
    });

    it("skips frames where either player or opponent participantFrame is missing", () => {
        const { match } = createLaneMatch();
        const timeline = createTimeline([
            createTimelineFrame([], 60000, {
                "1": createParticipantFrame({
                    participantId: 1,
                    totalGold: 600,
                }),
            }),
            createTimelineFrame([], 120000, {
                "6": createParticipantFrame({
                    participantId: 6,
                    totalGold: 900,
                }),
            }),
            createTimelineFrame([], 180000, {}),
            createTimelineFrame([], 240000, {
                "1": createParticipantFrame({
                    participantId: 1,
                    totalGold: 1500,
                    xp: 1200,
                    minionsKilled: 20,
                }),
                "6": createParticipantFrame({
                    participantId: 6,
                    totalGold: 1400,
                    xp: 1100,
                    minionsKilled: 18,
                }),
            }),
        ]);

        const report = analyzeLaneDifferential(match, timeline, "puuid-shen");

        expect(report.frames).toHaveLength(1);
        expect(report.frames[0]?.timestamp).toBe(240000);
        expect(report.frames[0]?.gold.difference).toBe(100);
    });

    it("returns an empty frames array when no usable participant frames exist", () => {
        const { match } = createLaneMatch();
        const timeline = createTimeline([createTimelineFrame([], 60000, {})]);

        const report = analyzeLaneDifferential(match, timeline, "puuid-shen");

        expect(report.frames).toEqual([]);
    });

    it("orders output frames chronologically even when input frames are out of order", () => {
        const { match } = createLaneMatch();
        const timeline = createTimeline([
            createTimelineFrame([], 600000, {
                "1": createParticipantFrame({ participantId: 1, totalGold: 4000 }),
                "6": createParticipantFrame({ participantId: 6, totalGold: 4200 }),
            }),
            createTimelineFrame([], 120000, {
                "1": createParticipantFrame({ participantId: 1, totalGold: 900 }),
                "6": createParticipantFrame({ participantId: 6, totalGold: 850 }),
            }),
            createTimelineFrame([], 360000, {
                "1": createParticipantFrame({ participantId: 1, totalGold: 2200 }),
                "6": createParticipantFrame({ participantId: 6, totalGold: 2100 }),
            }),
        ]);

        const report = analyzeLaneDifferential(match, timeline, "puuid-shen");

        expect(report.frames.map((frame) => frame.timestamp)).toEqual([
            120000, 360000, 600000,
        ]);
        expect(report.frames.map((frame) => frame.gameTime)).toEqual([
            "02:00",
            "06:00",
            "10:00",
        ]);
    });

    it("does not mutate the original match or timeline data", () => {
        const { match } = createLaneMatch();
        const timeline = createTimeline([
            createTimelineFrame([], 600000, {
                "1": createParticipantFrame({ participantId: 1, totalGold: 4000 }),
                "6": createParticipantFrame({ participantId: 6, totalGold: 4200 }),
            }),
            createTimelineFrame([], 120000, {
                "1": createParticipantFrame({ participantId: 1, totalGold: 900 }),
                "6": createParticipantFrame({ participantId: 6, totalGold: 850 }),
            }),
        ]);

        const matchSnapshot = structuredClone(match);
        const timelineSnapshot = structuredClone(timeline);

        analyzeLaneDifferential(match, timeline, "puuid-shen");

        expect(match).toEqual(matchSnapshot);
        expect(timeline).toEqual(timelineSnapshot);
    });

    it("throws when match and timeline have different matchIds", () => {
        const { match } = createLaneMatch();
        const mismatchedTimeline = createTimeline([], "DIFFERENT_MATCH_999");

        expect(() =>
            analyzeLaneDifferential(match, mismatchedTimeline, "puuid-shen"),
        ).toThrow(
            "Match ID mismatch: match (TEST_MATCH_1) does not match timeline (DIFFERENT_MATCH_999)",
        );
    });

    it("throws when target player or lane opponent cannot be resolved", () => {
        const { match } = createLaneMatch();
        const timeline = createTimeline([]);

        expect(() =>
            analyzeLaneDifferential(match, timeline, "unknown-puuid"),
        ).toThrow("Missing player with puuid unknown-puuid");

        const soloMatch = createMatch([
            createParticipant({
                puuid: "puuid-solo",
                participantId: 1,
                teamId: 100,
                teamPosition: "TOP",
            }),
        ]);
        expect(() =>
            analyzeLaneDifferential(soloMatch, timeline, "puuid-solo"),
        ).toThrow("Missing opponent in team position TOP");
    });
});

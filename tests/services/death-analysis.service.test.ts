import { describe, expect, it } from "vitest";
import { analyzePlayerDeaths } from "../../src/services/analysis.service.js";
import type { TimelineEvent } from "../../src/types/riot.types.js";
import { createMatch, createParticipant } from "../fixtures/match.fixture.js";
import { createSampleRealMatch } from "../fixtures/sample-match.fixture.js";
import {
    createKillEvent,
    createTimeline,
    createTimelineFrame,
} from "../fixtures/timeline.fixture.js";

function createStandardMatch() {
    const garen = createParticipant({
        puuid: "puuid-garen",
        participantId: 1,
        championName: "Garen",
        teamId: 100,
    });
    const wukong = createParticipant({
        puuid: "puuid-wukong",
        participantId: 6,
        championName: "Wukong",
        teamId: 200,
    });
    const gnar = createParticipant({
        puuid: "puuid-gnar",
        participantId: 7,
        championName: "Gnar",
        teamId: 200,
    });
    const darius = createParticipant({
        puuid: "puuid-darius",
        participantId: 8,
        championName: "Darius",
        teamId: 200,
    });

    return {
        garen,
        wukong,
        gnar,
        darius,
        match: createMatch([garen, wukong, gnar, darius]),
    };
}

describe("analyzePlayerDeaths", () => {
    it("returns only deaths belonging to the target player with mapped champion names", () => {
        const { match } = createStandardMatch();
        const timeline = createTimeline([
            createTimelineFrame(
                [
                    {
                        type: "ITEM_PURCHASED",
                        timestamp: 120000,
                        participantId: 1,
                        itemId: 1055,
                    },
                    createKillEvent({
                        timestamp: 300000,
                        killerId: 1,
                        victimId: 6,
                        assistingParticipantIds: [],
                    }),
                    createKillEvent({
                        timestamp: 400000,
                        killerId: 8,
                        victimId: 7,
                        assistingParticipantIds: [6],
                    }),
                    createKillEvent({
                        timestamp: 584000,
                        killerId: 6,
                        victimId: 1,
                        assistingParticipantIds: [7, 8],
                        position: { x: 4200, y: 12500 },
                    }),
                ],
                600000,
            ),
        ]);

        expect(analyzePlayerDeaths(match, timeline, "puuid-garen")).toEqual([
            {
                timestamp: 584000,
                gameTime: "09:44",
                victim: "Garen",
                killer: "Wukong",
                assists: ["Gnar", "Darius"],
                position: { x: 4200, y: 12500 },
            },
        ]);
    });

    it("orders deaths chronologically even when frames and events are out of order", () => {
        const { match } = createStandardMatch();
        const timeline = createTimeline([
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 792000,
                        killerId: 8,
                        victimId: 1,
                        assistingParticipantIds: [],
                        position: { x: 3100, y: 11800 },
                    }),
                    createKillEvent({
                        timestamp: 600000,
                        killerId: 7,
                        victimId: 1,
                        assistingParticipantIds: [],
                        position: { x: 3500, y: 11000 },
                    }),
                ],
                800000,
            ),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 584000,
                        killerId: 6,
                        victimId: 1,
                        assistingParticipantIds: [7],
                        position: { x: 4200, y: 12500 },
                    }),
                ],
                600000,
            ),
        ]);

        const deaths = analyzePlayerDeaths(match, timeline, "puuid-garen");

        expect(deaths.map((death) => death.timestamp)).toEqual([
            584000, 600000, 792000,
        ]);
        expect(deaths.map((death) => death.gameTime)).toEqual([
            "09:44",
            "10:00",
            "13:12",
        ]);
    });

    it("handles solo kills without assistingParticipantIds and filters unknown assist IDs", () => {
        const { match } = createStandardMatch();
        const soloKillEvent: TimelineEvent = {
            type: "CHAMPION_KILL",
            timestamp: 792000,
            killerId: 8,
            victimId: 1,
            position: { x: 3100, y: 11800 },
        };
        const unknownAssistEvent = createKillEvent({
            timestamp: 850000,
            killerId: 6,
            victimId: 1,
            assistingParticipantIds: [7, 99],
            position: { x: 3200, y: 11900 },
        });
        const timeline = createTimeline([
            createTimelineFrame([soloKillEvent, unknownAssistEvent]),
        ]);

        const deaths = analyzePlayerDeaths(match, timeline, "puuid-garen");

        expect(deaths[0]?.assists).toEqual([]);
        expect(deaths[1]?.assists).toEqual(["Gnar"]);
    });

    it("returns null killer for executions (killerId 0) or missing killerId", () => {
        const { match } = createStandardMatch();
        const executionEvent = createKillEvent({
            timestamp: 200000,
            killerId: 0,
            victimId: 1,
            assistingParticipantIds: [],
        });
        const missingKillerEvent: TimelineEvent = {
            type: "CHAMPION_KILL",
            timestamp: 300000,
            victimId: 1,
            position: { x: 1000, y: 2000 },
        };
        const timeline = createTimeline([
            createTimelineFrame([executionEvent, missingKillerEvent]),
        ]);

        const deaths = analyzePlayerDeaths(match, timeline, "puuid-garen");

        expect(deaths[0]?.killer).toBeNull();
        expect(deaths[1]?.killer).toBeNull();
    });

    it("returns null position when event position is missing", () => {
        const { match } = createStandardMatch();
        const noPositionEvent: TimelineEvent = {
            type: "CHAMPION_KILL",
            timestamp: 450000,
            killerId: 6,
            victimId: 1,
            assistingParticipantIds: [7],
        };
        const timeline = createTimeline([
            createTimelineFrame([noPositionEvent]),
        ]);

        const deaths = analyzePlayerDeaths(match, timeline, "puuid-garen");

        expect(deaths).toEqual([
            {
                timestamp: 450000,
                gameTime: "07:30",
                victim: "Garen",
                killer: "Wukong",
                assists: ["Gnar"],
                position: null,
            },
        ]);
    });

    it("returns an empty array when the target player has zero deaths", () => {
        const { match } = createStandardMatch();
        const timeline = createTimeline([
            createTimelineFrame([
                createKillEvent({
                    timestamp: 300000,
                    killerId: 1,
                    victimId: 6,
                }),
            ]),
        ]);

        expect(analyzePlayerDeaths(match, timeline, "puuid-garen")).toEqual([]);
    });

    it("throws when match and timeline have different matchIds", () => {
        const { match } = createStandardMatch();
        const mismatchedTimeline = createTimeline([], "DIFFERENT_MATCH_999");

        expect(() =>
            analyzePlayerDeaths(match, mismatchedTimeline, "puuid-garen"),
        ).toThrow(
            "Match ID mismatch: match (TEST_MATCH_1) does not match timeline (DIFFERENT_MATCH_999)",
        );
    });

    it("throws when the target player PUUID is not in the match", () => {
        const { match } = createStandardMatch();
        const timeline = createTimeline();

        expect(() =>
            analyzePlayerDeaths(match, timeline, "unknown-puuid"),
        ).toThrow("Missing player with puuid unknown-puuid");
    });

    it("does not mutate the original match or timeline data", () => {
        const { match } = createStandardMatch();
        const timeline = createTimeline([
            createTimelineFrame([
                createKillEvent({
                    timestamp: 900000,
                    killerId: 8,
                    victimId: 1,
                    position: { x: 2000, y: 3000 },
                }),
                createKillEvent({
                    timestamp: 300000,
                    killerId: 6,
                    victimId: 1,
                    position: { x: 4000, y: 5000 },
                }),
            ]),
        ]);

        const matchSnapshot = structuredClone(match);
        const timelineSnapshot = structuredClone(timeline);

        const deaths = analyzePlayerDeaths(match, timeline, "puuid-garen");
        if (deaths[0]?.position) {
            deaths[0].position.x = 99999;
        }

        expect(match).toEqual(matchSnapshot);
        expect(timeline).toEqual(timelineSnapshot);
    });

    it("matches a 10-player real-match fixture death count and structure", () => {
        const { match, timeline, targetPuuid } = createSampleRealMatch();
        const targetPlayer = match.info.participants.find(
            (participant) => participant.puuid === targetPuuid,
        );
        expect(targetPlayer).toBeDefined();

        const deaths = analyzePlayerDeaths(match, timeline, targetPuuid);

        expect(deaths).toHaveLength(targetPlayer!.deaths);
        for (let i = 0; i < deaths.length; i++) {
            const death = deaths[i]!;
            expect(death.victim).toBe(targetPlayer!.championName);
            expect(death.gameTime).toMatch(/^\d{2,}:\d{2}$/);
            if (i > 0) {
                expect(death.timestamp).toBeGreaterThanOrEqual(
                    deaths[i - 1]!.timestamp,
                );
            }
        }
    });
});

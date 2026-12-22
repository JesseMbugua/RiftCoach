import { describe, expect, it } from "vitest";
import { computeKdaTimeline } from "../../src/services/analysis.service.js";
import {
    createKillEvent,
    createParticipantFrame,
    createTimeline,
    createTimelineFrame,
} from "../fixtures/timeline.fixture.js";

describe("computeKdaTimeline", () => {
    it("accumulates kills, deaths, assists, and reads level at each frame timestamp", () => {
        const timeline = createTimeline([
            createTimelineFrame([], 0, {
                "1": createParticipantFrame({ participantId: 1, level: 1 }),
            }),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 180000,
                        killerId: 1,
                        victimId: 6,
                        assistingParticipantIds: [2],
                    }),
                    createKillEvent({
                        timestamp: 250000,
                        killerId: 2,
                        victimId: 7,
                        assistingParticipantIds: [1],
                    }),
                ],
                300000,
                {
                    "1": createParticipantFrame({ participantId: 1, level: 5 }),
                },
            ),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 500000,
                        killerId: 6,
                        victimId: 1,
                        assistingParticipantIds: [7],
                    }),
                    createKillEvent({
                        timestamp: 550000,
                        killerId: 8,
                        victimId: 2,
                        assistingParticipantIds: [9],
                    }),
                ],
                600000,
                {
                    "1": createParticipantFrame({ participantId: 1, level: 8 }),
                },
            ),
        ]);

        const kda = computeKdaTimeline(timeline, 1, [
            { timestamp: 0, gameTime: "00:00" },
            { timestamp: 300000, gameTime: "05:00" },
            { timestamp: 600000, gameTime: "10:00" },
        ]);

        expect(kda).toEqual([
            {
                timestamp: 0,
                gameTime: "00:00",
                kills: 0,
                deaths: 0,
                assists: 0,
                level: 1,
            },
            {
                timestamp: 300000,
                gameTime: "05:00",
                kills: 1,
                deaths: 0,
                assists: 1,
                level: 5,
            },
            {
                timestamp: 600000,
                gameTime: "10:00",
                kills: 1,
                deaths: 1,
                assists: 1,
                level: 8,
            },
        ]);
    });

    it("handles out-of-order events and returns null level when participantFrame is missing", () => {
        const timeline = createTimeline([
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 400000,
                        killerId: 6,
                        victimId: 1,
                    }),
                    createKillEvent({
                        timestamp: 200000,
                        killerId: 1,
                        victimId: 6,
                    }),
                ],
                600000,
                {},
            ),
        ]);

        const kda = computeKdaTimeline(timeline, 1, [
            { timestamp: 300000, gameTime: "05:00" },
            { timestamp: 600000, gameTime: "10:00" },
        ]);

        expect(kda[0]).toEqual({
            timestamp: 300000,
            gameTime: "05:00",
            kills: 1,
            deaths: 0,
            assists: 0,
            level: null,
        });
        expect(kda[1]).toEqual({
            timestamp: 600000,
            gameTime: "10:00",
            kills: 1,
            deaths: 1,
            assists: 0,
            level: null,
        });
    });
});

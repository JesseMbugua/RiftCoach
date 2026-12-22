import type { MatchDetails, MatchTimeline } from "../../src/types/riot.types.js";
import { createMatch, createParticipant } from "./match.fixture.js";
import {
    createKillEvent,
    createTimeline,
    createTimelineFrame,
} from "./timeline.fixture.js";

/**
 * Portable, anonymized fixture modeled on a real 10-player ranked match (EUW1_8053663801)
 * so integration-style tests run deterministically without depending on gitignored data/.
 */
export function createSampleRealMatch(): {
    match: MatchDetails;
    timeline: MatchTimeline;
    targetPuuid: string;
} {
    const participants = [
        createParticipant({
            puuid: "sample-puuid-1",
            participantId: 1,
            riotIdGameName: "SampleTop",
            riotIdTagline: "EUW",
            championName: "Shen",
            deaths: 5,
            teamId: 100,
            teamPosition: "TOP",
        }),
        createParticipant({
            puuid: "sample-puuid-2",
            participantId: 2,
            championName: "Volibear",
            deaths: 12,
            teamId: 100,
            teamPosition: "JUNGLE",
        }),
        createParticipant({
            puuid: "sample-puuid-3",
            participantId: 3,
            championName: "Veigar",
            deaths: 8,
            teamId: 100,
            teamPosition: "MIDDLE",
        }),
        createParticipant({
            puuid: "sample-puuid-4",
            participantId: 4,
            championName: "Jinx",
            deaths: 9,
            teamId: 100,
            teamPosition: "BOTTOM",
        }),
        createParticipant({
            puuid: "sample-puuid-5",
            participantId: 5,
            championName: "Galio",
            deaths: 9,
            teamId: 100,
            teamPosition: "UTILITY",
        }),
        createParticipant({
            puuid: "sample-puuid-6",
            participantId: 6,
            championName: "Gangplank",
            deaths: 6,
            teamId: 200,
            teamPosition: "TOP",
        }),
        createParticipant({
            puuid: "sample-puuid-7",
            participantId: 7,
            championName: "Quinn",
            deaths: 8,
            teamId: 200,
            teamPosition: "JUNGLE",
        }),
        createParticipant({
            puuid: "sample-puuid-8",
            participantId: 8,
            championName: "Lux",
            deaths: 0,
            teamId: 200,
            teamPosition: "MIDDLE",
        }),
        createParticipant({
            puuid: "sample-puuid-9",
            participantId: 9,
            championName: "Jhin",
            deaths: 6,
            teamId: 200,
            teamPosition: "BOTTOM",
        }),
        createParticipant({
            puuid: "sample-puuid-10",
            participantId: 10,
            championName: "Anivia",
            deaths: 7,
            teamId: 200,
            teamPosition: "UTILITY",
        }),
    ];

    const match: MatchDetails = {
        ...createMatch(participants),
        metadata: {
            matchId: "SAMPLE_REAL_MATCH_1",
            participants: participants.map((p) => p.puuid),
        },
    };

    const timeline: MatchTimeline = createTimeline(
        [
            createTimelineFrame([], 0),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 834862,
                        killerId: 6,
                        victimId: 1,
                        assistingParticipantIds: [],
                        position: { x: 3641, y: 10739 },
                    }),
                ],
                840000,
            ),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 940027,
                        killerId: 6,
                        victimId: 1,
                        assistingParticipantIds: [9, 10],
                        position: { x: 5868, y: 8776 },
                    }),
                ],
                960000,
            ),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 1059332,
                        killerId: 8,
                        victimId: 1,
                        assistingParticipantIds: [6, 7, 10],
                        position: { x: 8052, y: 7622 },
                    }),
                ],
                1080000,
            ),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 1756063,
                        killerId: 8,
                        victimId: 1,
                        assistingParticipantIds: [9, 10],
                        position: { x: 4250, y: 3393 },
                    }),
                ],
                1800000,
            ),
            createTimelineFrame(
                [
                    createKillEvent({
                        timestamp: 1959210,
                        killerId: 6,
                        victimId: 1,
                        assistingParticipantIds: [7, 8, 9],
                        position: { x: 2585, y: 1717 },
                    }),
                ],
                1980000,
            ),
        ],
        "SAMPLE_REAL_MATCH_1",
    );

    return { match, timeline, targetPuuid: "sample-puuid-1" };
}

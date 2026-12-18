import type {
    MatchTimeline,
    TimelineEvent,
    TimelineFrame,
} from "../../src/types/riot.types.js";

export function createKillEvent(
    overrides: Partial<TimelineEvent> = {},
): TimelineEvent {
    return {
        type: "CHAMPION_KILL",
        timestamp: 60000,
        killerId: 2,
        victimId: 1,
        assistingParticipantIds: [],
        position: { x: 5000, y: 5000 },
        ...overrides,
    };
}

export function createTimelineFrame(
    events: TimelineEvent[] = [],
    timestamp = 60000,
): TimelineFrame {
    return {
        timestamp,
        events,
        participantFrames: {},
    };
}

export function createTimeline(
    frames: TimelineFrame[] = [],
    matchId = "TEST_MATCH_1",
): MatchTimeline {
    return {
        metadata: {
            matchId,
            participants: [],
        },
        info: {
            frameInterval: 60000,
            frames,
        },
    };
}

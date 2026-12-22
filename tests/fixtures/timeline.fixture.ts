import type {
    MatchTimeline,
    ParticipantFrame,
    TimelineEvent,
    TimelineFrame,
} from "../../src/types/riot.types.js";

export function createParticipantFrame(
    overrides: Partial<ParticipantFrame> = {},
): ParticipantFrame {
    return {
        participantId: 1,
        currentGold: 500,
        totalGold: 500,
        level: 1,
        xp: 0,
        minionsKilled: 0,
        jungleMinionsKilled: 0,
        position: { x: 0, y: 0 },
        ...overrides,
    };
}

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
    participantFrames: Record<string, ParticipantFrame> = {},
): TimelineFrame {
    return {
        timestamp,
        events,
        participantFrames,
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

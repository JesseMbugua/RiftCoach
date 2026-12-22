import type { KdaTimelinePoint } from "../types/analysis.types.js";
import type { MatchTimeline } from "../types/riot.types.js";

/**
 * Computes cumulative kills, deaths, assists, and level for a participant at each target frame timestamp.
 *
 * Precondition: `frames` must be ordered chronologically (ascending `timestamp`) because the
 * internal event pointer advances monotonically.
 *
 * Time complexity: O(F + E + A + K log K), where:
 * - F = timeline frames traversed
 * - E = total timeline events scanned
 * - A = total assisting participant entries inspected across CHAMPION_KILL events
 * - K = number of kill/death/assist events involving the target participant
 */
export function computeKdaTimeline(
    timeline: MatchTimeline,
    participantId: number,
    frames: Array<{ timestamp: number; gameTime: string }>,
): KdaTimelinePoint[] {
    const relevantEvents: Array<{
        timestamp: number;
        killerId?: number;
        victimId?: number;
        assistingParticipantIds?: number[];
    }> = [];
    const levelByTimestamp = new Map<number, number>();
    const participantKey = String(participantId);

    for (const frame of timeline.info.frames) {
        const participantFrame = frame.participantFrames[participantKey];
        if (participantFrame) {
            levelByTimestamp.set(frame.timestamp, participantFrame.level);
        }

        for (const event of frame.events) {
            if (event.type !== "CHAMPION_KILL") continue;
            if (
                event.killerId === participantId ||
                event.victimId === participantId ||
                event.assistingParticipantIds?.includes(participantId)
            ) {
                relevantEvents.push(event);
            }
        }
    }

    relevantEvents.sort((a, b) => a.timestamp - b.timestamp);

    let kills = 0;
    let deaths = 0;
    let assists = 0;
    let eventIndex = 0;

    return frames.map((frame) => {
        while (
            eventIndex < relevantEvents.length &&
            relevantEvents[eventIndex]!.timestamp <= frame.timestamp
        ) {
            const event = relevantEvents[eventIndex]!;
            if (event.killerId === participantId) kills++;
            if (event.victimId === participantId) deaths++;
            if (event.assistingParticipantIds?.includes(participantId)) assists++;
            eventIndex++;
        }

        return {
            timestamp: frame.timestamp,
            gameTime: frame.gameTime,
            kills,
            deaths,
            assists,
            level: levelByTimestamp.get(frame.timestamp) ?? null,
        };
    });
}

import type {
    AnalyzedItemEvent,
    CompletedItemMilestone,
    InventoryItemEntry,
    InventorySnapshot,
    ItemEventType,
    ItemMetadata,
    ItemMetadataMap,
    LaneItemAnalysisReport,
    PlayerItemProgression,
} from "../types/analysis.types.js";
import type {
    MatchDetails,
    MatchTimeline,
    TimelineEvent,
} from "../types/riot.types.js";
import { formatGameTime } from "../utils/time.utils.js";
import { findLaneOpponent, findPlayer } from "./player.service.js";

const ITEM_EVENT_TYPES = new Set<ItemEventType>([
    "ITEM_PURCHASED",
    "ITEM_SOLD",
    "ITEM_DESTROYED",
    "ITEM_UNDO",
]);

const EXCLUDED_COMPLETION_TAGS = new Set(["Consumable", "Trinket"]);
const LEGENDARY_GOLD_THRESHOLD = 2000;

interface IndexedItemEvent {
    order: number;
    timestamp: number;
    participantId: number;
    type: ItemEventType;
    itemId: number;
    beforeId?: number;
    afterId?: number;
}

function isItemEventType(type: string): type is ItemEventType {
    return ITEM_EVENT_TYPES.has(type as ItemEventType);
}

/**
 * Classification rule for completed items:
 * - Excludes Consumables and Trinkets.
 * - Requires build components (`from.length > 0`) AND either no further upgrades (`into.length === 0`)
 *   or `goldTotal >= 2000` (covers Legendary items that upgrade into Ornn Masterwork items, plus Tier-2 boots).
 */
export function isCompletedItem(item: ItemMetadata | undefined): boolean {
    if (!item) return false;
    if (item.tags.some((tag) => EXCLUDED_COMPLETION_TAGS.has(tag))) {
        return false;
    }
    if (item.from.length === 0) {
        return false;
    }
    return item.into.length === 0 || item.goldTotal >= LEGENDARY_GOLD_THRESHOLD;
}

function extractOrderedItemEvents(
    timeline: MatchTimeline,
    participantId: number,
): IndexedItemEvent[] {
    const events: IndexedItemEvent[] = [];
    let order = 0;

    for (const frame of timeline.info.frames) {
        for (const event of frame.events) {
            if (
                event.participantId !== participantId ||
                !isItemEventType(event.type)
            ) {
                order++;
                continue;
            }

            const indexed: IndexedItemEvent = {
                order,
                timestamp: event.timestamp,
                participantId,
                type: event.type,
                itemId:
                    event.type === "ITEM_UNDO"
                        ? (event.beforeId && event.beforeId > 0
                              ? event.beforeId
                              : (event.afterId ?? 0))
                        : (event.itemId ?? 0),
            };
            if (typeof event.beforeId === "number") {
                indexed.beforeId = event.beforeId;
            }
            if (typeof event.afterId === "number") {
                indexed.afterId = event.afterId;
            }

            events.push(indexed);
            order++;
        }
    }

    events.sort(
        (a, b) => a.timestamp - b.timestamp || a.order - b.order,
    );

    return events;
}

function addItemCount(inventory: Map<number, number>, itemId: number): void {
    if (itemId <= 0) return;
    inventory.set(itemId, (inventory.get(itemId) ?? 0) + 1);
}

function removeItemCount(inventory: Map<number, number>, itemId: number): void {
    if (itemId <= 0) return;
    const current = inventory.get(itemId) ?? 0;
    if (current <= 1) {
        inventory.delete(itemId);
    } else {
        inventory.set(itemId, current - 1);
    }
}

function applyItemEventToInventory(
    inventory: Map<number, number>,
    event: IndexedItemEvent,
): void {
    switch (event.type) {
        case "ITEM_PURCHASED":
            addItemCount(inventory, event.itemId);
            break;
        case "ITEM_SOLD":
        case "ITEM_DESTROYED":
            removeItemCount(inventory, event.itemId);
            break;
        case "ITEM_UNDO":
            if (event.beforeId && event.beforeId > 0) {
                removeItemCount(inventory, event.beforeId);
            }
            if (event.afterId && event.afterId > 0) {
                addItemCount(inventory, event.afterId);
            }
            break;
    }
}

function snapshotInventory(
    inventory: Map<number, number>,
    metadata: ItemMetadataMap,
): InventoryItemEntry[] {
    const entries: InventoryItemEntry[] = [];
    for (const [itemId, count] of inventory.entries()) {
        const meta = metadata.get(itemId);
        entries.push({
            itemId,
            count,
            itemName: meta?.name ?? null,
            image: meta?.image ?? null,
            isCompletedItem: isCompletedItem(meta),
        });
    }
    entries.sort(
        (a, b) =>
            Number(b.isCompletedItem) - Number(a.isCompletedItem) ||
            a.itemId - b.itemId,
    );
    return entries;
}

/**
 * Reconstructs a participant's inventory at a specific timestamp via deterministic event replay.
 * Time complexity: O(F + E + K log K + I log I), where F = frames, E = total events,
 * K = participant item events, and I = distinct items in the resulting inventory.
 */
export function reconstructInventoryAt(
    timeline: MatchTimeline,
    participantId: number,
    targetTimestamp: number,
    metadata: ItemMetadataMap,
): InventoryItemEntry[] {
    const events = extractOrderedItemEvents(timeline, participantId);
    const inventory = new Map<number, number>();

    for (const event of events) {
        if (event.timestamp > targetTimestamp) {
            break;
        }
        applyItemEventToInventory(inventory, event);
    }

    return snapshotInventory(inventory, metadata);
}

/**
 * Reconstructs a participant's inventory across chronological timeline frames using a moving pointer.
 *
 * Precondition: `frames` must be ordered chronologically (ascending `timestamp`).
 *
 * Time complexity (excluding initial event sorting and per-frame snapshot copying): O(F + K),
 * where F is the number of target frames and K is the participant's item event count.
 */
export function reconstructInventoryTimeline(
    timeline: MatchTimeline,
    participantId: number,
    frames: Array<{ timestamp: number; gameTime: string }>,
    metadata: ItemMetadataMap,
): InventorySnapshot[] {
    const events = extractOrderedItemEvents(timeline, participantId);
    const inventory = new Map<number, number>();
    let eventIndex = 0;

    return frames.map((frame) => {
        while (
            eventIndex < events.length &&
            events[eventIndex]!.timestamp <= frame.timestamp
        ) {
            applyItemEventToInventory(inventory, events[eventIndex]!);
            eventIndex++;
        }

        return {
            timestamp: frame.timestamp,
            gameTime: frame.gameTime,
            items: snapshotInventory(inventory, metadata),
        };
    });
}

function buildPlayerItemProgression(
    timeline: MatchTimeline,
    participantId: number,
    championName: string,
    metadata: ItemMetadataMap,
): PlayerItemProgression {
    const orderedEvents = extractOrderedItemEvents(timeline, participantId);
    const analyzedEvents: AnalyzedItemEvent[] = [];
    const completedItems: CompletedItemMilestone[] = [];

    for (const event of orderedEvents) {
        const meta = metadata.get(event.itemId);
        const completed =
            event.type === "ITEM_PURCHASED" && isCompletedItem(meta);

        const analyzed: AnalyzedItemEvent = {
            timestamp: event.timestamp,
            gameTime: formatGameTime(event.timestamp),
            participantId,
            itemId: event.itemId,
            itemName: meta?.name ?? null,
            image: meta?.image ?? null,
            eventType: event.type,
            isCompletedItem: completed,
        };
        if (typeof event.beforeId === "number") {
            analyzed.beforeId = event.beforeId;
        }
        if (typeof event.afterId === "number") {
            analyzed.afterId = event.afterId;
        }
        analyzedEvents.push(analyzed);

        if (completed) {
            completedItems.push({
                timestamp: event.timestamp,
                gameTime: formatGameTime(event.timestamp),
                itemId: event.itemId,
                itemName: meta?.name ?? null,
                image: meta?.image ?? null,
                goldTotal: meta?.goldTotal ?? null,
            });
        } else if (
            event.type === "ITEM_UNDO" &&
            event.beforeId &&
            event.beforeId > 0
        ) {
            // If the player undid a completed item purchase, remove its most recent milestone.
            for (let i = completedItems.length - 1; i >= 0; i--) {
                if (completedItems[i]!.itemId === event.beforeId) {
                    completedItems.splice(i, 1);
                    break;
                }
            }
        }
    }

    return {
        participantId,
        championName,
        events: analyzedEvents,
        completedItems,
        firstCompletedItem: completedItems[0] ?? null,
    };
}

/**
 * Analyzes item progression and completed-item timing differentials between a player and their lane opponent.
 * Time complexity: O(P + F + E + K log K), where P = participants, F = timeline frames,
 * E = total events scanned, and K = combined item events for player and opponent.
 */
export function analyzeLaneItemProgression(
    match: MatchDetails,
    timeline: MatchTimeline,
    puuid: string,
    metadata: ItemMetadataMap,
    metadataPatch: string | null = null,
): LaneItemAnalysisReport {
    if (match.metadata.matchId !== timeline.metadata.matchId) {
        throw new Error(
            `Match ID mismatch: match (${match.metadata.matchId}) does not match timeline (${timeline.metadata.matchId})`,
        );
    }

    const targetPlayer = findPlayer(match, puuid);
    const laneOpponent = findLaneOpponent(match, targetPlayer);

    const player = buildPlayerItemProgression(
        timeline,
        targetPlayer.participantId,
        targetPlayer.championName,
        metadata,
    );
    const opponent = buildPlayerItemProgression(
        timeline,
        laneOpponent.participantId,
        laneOpponent.championName,
        metadata,
    );

    const firstCompletedItemDiffMs =
        player.firstCompletedItem && opponent.firstCompletedItem
            ? opponent.firstCompletedItem.timestamp -
              player.firstCompletedItem.timestamp
            : null;

    return {
        matchId: match.metadata.matchId,
        gameVersion: match.info.gameVersion,
        metadataPatch,
        teamPosition: targetPlayer.teamPosition,
        player,
        opponent,
        firstCompletedItemDiffMs,
    };
}

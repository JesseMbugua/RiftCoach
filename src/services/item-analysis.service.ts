import type {
    AnalyzedItemEvent,
    CompletedItemMilestone,
    InventoryItemEntry,
    InventorySnapshot,
    ItemCategory,
    ItemEventType,
    ItemMetadata,
    ItemMetadataMap,
    LaneItemAnalysisReport,
    PlayerItemProgression,
} from "../types/analysis.types.js";
import type { MatchDetails, MatchTimeline } from "../types/riot.types.js";
import { formatGameTime } from "../utils/time.utils.js";
import { findLaneOpponent, findPlayer } from "./player.service.js";

const ITEM_EVENT_TYPES = new Set<ItemEventType>([
    "ITEM_PURCHASED",
    "ITEM_SOLD",
    "ITEM_DESTROYED",
    "ITEM_UNDO",
]);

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

interface ShopTransaction {
    kind: "PURCHASE" | "SALE";
    timestamp: number;
    itemId: number;
    destroyedIds: number[];
}

interface InventoryReplayState {
    inventory: Map<number, number>;
    undoStack: ShopTransaction[];
    pendingDestroyedTimestamp: number | null;
    pendingDestroyedIds: number[];
}

function isItemEventType(type: string): type is ItemEventType {
    return ITEM_EVENT_TYPES.has(type as ItemEventType);
}

/**
 * Classifies an item into distinct domain categories so legendary power spikes
 * are never conflated with Tier-2 boots, components, consumables, trinkets, or unknown IDs.
 */
export function classifyItem(item: ItemMetadata | undefined): ItemCategory {
    if (!item) return "unknown";
    if (item.tags.includes("Consumable")) return "consumable";
    if (item.tags.includes("Trinket")) return "trinket";
    if (item.tags.includes("Boots")) return "boots";
    if (
        item.from.length > 0 &&
        (item.into.length === 0 || item.goldTotal >= LEGENDARY_GOLD_THRESHOLD)
    ) {
        return "legendary";
    }
    return "component";
}

/**
 * Returns true for completed Legendaries and Tier-2+ upgraded boots (`from.length > 0`).
 */
export function isCompletedItem(item: ItemMetadata | undefined): boolean {
    if (!item) return false;
    const category = classifyItem(item);
    if (category === "legendary") return true;
    if (category === "boots" && item.from.length > 0) return true;
    return false;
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
                        ? event.beforeId && event.beforeId > 0
                            ? event.beforeId
                            : (event.afterId ?? 0)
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

    events.sort((a, b) => a.timestamp - b.timestamp || a.order - b.order);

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

function createReplayState(): InventoryReplayState {
    return {
        inventory: new Map<number, number>(),
        undoStack: [],
        pendingDestroyedTimestamp: null,
        pendingDestroyedIds: [],
    };
}

function popMatchingTransaction(
    stack: ShopTransaction[],
    kind: "PURCHASE" | "SALE",
    itemId: number,
): ShopTransaction | undefined {
    for (let i = stack.length - 1; i >= 0; i--) {
        const tx = stack[i]!;
        if (tx.kind === kind && tx.itemId === itemId) {
            stack.splice(i, 1);
            return tx;
        }
    }
    return undefined;
}

interface ApplyEventResult {
    reversedPurchaseItemId: number | null;
}

/**
 * Applies a single item event to the replay state and reports if a purchase was reversed.
 *
 * Note: Grouping same-timestamp ITEM_DESTROYED + ITEM_PURCHASED into one atomic upgrade
 * transaction is based on observed Riot timeline behavior (not a guaranteed Riot API contract).
 * If an ITEM_UNDO has no matching prior transaction on `undoStack` (e.g. a truncated timeline),
 * direct beforeId/afterId adjustments are applied defensively without fabricating component restores.
 */
function applyItemEvent(
    state: InventoryReplayState,
    event: IndexedItemEvent,
): ApplyEventResult {
    if (
        state.pendingDestroyedTimestamp !== null &&
        event.timestamp !== state.pendingDestroyedTimestamp
    ) {
        state.pendingDestroyedTimestamp = null;
        state.pendingDestroyedIds = [];
    }

    switch (event.type) {
        case "ITEM_DESTROYED":
            removeItemCount(state.inventory, event.itemId);
            if (state.pendingDestroyedTimestamp !== event.timestamp) {
                state.pendingDestroyedTimestamp = event.timestamp;
                state.pendingDestroyedIds = [];
            }
            if (event.itemId > 0) {
                state.pendingDestroyedIds.push(event.itemId);
            }
            return { reversedPurchaseItemId: null };

        case "ITEM_PURCHASED": {
            addItemCount(state.inventory, event.itemId);
            const destroyedIds =
                state.pendingDestroyedTimestamp === event.timestamp
                    ? state.pendingDestroyedIds
                    : [];
            state.pendingDestroyedTimestamp = null;
            state.pendingDestroyedIds = [];
            state.undoStack.push({
                kind: "PURCHASE",
                timestamp: event.timestamp,
                itemId: event.itemId,
                destroyedIds,
            });
            return { reversedPurchaseItemId: null };
        }

        case "ITEM_SOLD":
            removeItemCount(state.inventory, event.itemId);
            state.undoStack.push({
                kind: "SALE",
                timestamp: event.timestamp,
                itemId: event.itemId,
                destroyedIds: [],
            });
            return { reversedPurchaseItemId: null };

        case "ITEM_UNDO": {
            const beforeId = event.beforeId ?? 0;
            const afterId = event.afterId ?? 0;
            let reversedPurchaseItemId: number | null = null;

            if (beforeId > 0) {
                removeItemCount(state.inventory, beforeId);
                reversedPurchaseItemId = beforeId;
                const tx = popMatchingTransaction(
                    state.undoStack,
                    "PURCHASE",
                    beforeId,
                );
                if (tx) {
                    for (const restoredId of tx.destroyedIds) {
                        addItemCount(state.inventory, restoredId);
                    }
                }
            }

            if (afterId > 0) {
                addItemCount(state.inventory, afterId);
                popMatchingTransaction(state.undoStack, "SALE", afterId);
            }

            // Observed Riot behavior: certain upgrade undos emit beforeId=0, afterId=0; reverse last transaction.
            if (beforeId === 0 && afterId === 0 && state.undoStack.length > 0) {
                const lastTx = state.undoStack.pop()!;
                if (lastTx.kind === "PURCHASE") {
                    removeItemCount(state.inventory, lastTx.itemId);
                    reversedPurchaseItemId = lastTx.itemId;
                    for (const restoredId of lastTx.destroyedIds) {
                        addItemCount(state.inventory, restoredId);
                    }
                } else {
                    addItemCount(state.inventory, lastTx.itemId);
                }
            }
            return { reversedPurchaseItemId };
        }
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
            category: classifyItem(meta),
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
 * Time complexity: O(F + E + K log K + U * K + I log I), where F = timeline frames, E = total events,
 * K = participant item events, U = undo events (scanning the undo stack), and I = distinct items in inventory.
 */
export function reconstructInventoryAt(
    timeline: MatchTimeline,
    participantId: number,
    targetTimestamp: number,
    metadata: ItemMetadataMap,
): InventoryItemEntry[] {
    const events = extractOrderedItemEvents(timeline, participantId);
    const state = createReplayState();

    for (const event of events) {
        if (event.timestamp > targetTimestamp) {
            break;
        }
        applyItemEvent(state, event);
    }

    return snapshotInventory(state.inventory, metadata);
}

/**
 * Reconstructs a participant's inventory across chronological target frames using a moving pointer.
 *
 * Precondition: `frames` must be ordered chronologically (ascending `timestamp`).
 *
 * Full time complexity: O(F_timeline + E + K log K + U * K + F_target * I log I), where:
 * - F_timeline + E = initial scan of all timeline frames and events
 * - K log K = sorting the participant's K item events
 * - U * K = worst-case undo-stack lookups across U undo events
 * - F_target * I log I = copying and sorting I distinct inventory items per target frame
 * (The moving-pointer traversal itself, excluding event extraction/sorting, undo search, and snapshot copying, is O(F_target + K).)
 */
export function reconstructInventoryTimeline(
    timeline: MatchTimeline,
    participantId: number,
    frames: Array<{ timestamp: number; gameTime: string }>,
    metadata: ItemMetadataMap,
): InventorySnapshot[] {
    const events = extractOrderedItemEvents(timeline, participantId);
    const state = createReplayState();
    let eventIndex = 0;

    return frames.map((frame) => {
        while (
            eventIndex < events.length &&
            events[eventIndex]!.timestamp <= frame.timestamp
        ) {
            applyItemEvent(state, events[eventIndex]!);
            eventIndex++;
        }

        return {
            timestamp: frame.timestamp,
            gameTime: frame.gameTime,
            items: snapshotInventory(state.inventory, metadata),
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
    const replayState = createReplayState();
    const analyzedEvents: AnalyzedItemEvent[] = [];
    const completedItems: CompletedItemMilestone[] = [];

    for (const event of orderedEvents) {
        const { reversedPurchaseItemId } = applyItemEvent(replayState, event);
        const meta = metadata.get(event.itemId);
        const category = classifyItem(meta);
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
            category,
            isCompletedItem: completed,
        };
        if (typeof event.beforeId === "number") {
            analyzed.beforeId = event.beforeId;
        }
        if (typeof event.afterId === "number") {
            analyzed.afterId = event.afterId;
        }
        analyzedEvents.push(analyzed);

        if (completed && (category === "legendary" || category === "boots")) {
            completedItems.push({
                timestamp: event.timestamp,
                gameTime: formatGameTime(event.timestamp),
                itemId: event.itemId,
                itemName: meta?.name ?? null,
                image: meta?.image ?? null,
                goldTotal: meta?.goldTotal ?? null,
                category,
            });
        } else if (reversedPurchaseItemId !== null) {
            for (let i = completedItems.length - 1; i >= 0; i--) {
                if (completedItems[i]!.itemId === reversedPurchaseItemId) {
                    completedItems.splice(i, 1);
                    break;
                }
            }
        }
    }

    const firstLegendaryItem =
        completedItems.find((item) => item.category === "legendary") ?? null;

    return {
        participantId,
        championName,
        events: analyzedEvents,
        completedItems,
        firstCompletedItem: completedItems[0] ?? null,
        firstLegendaryItem,
    };
}

/**
 * Analyzes item progression and first-legendary / first-completed timing differentials
 * between a target player and their lane opponent.
 *
 * Time complexity: O(P + F + E + K log K + U * (K + C)), where P = participants, F = timeline frames,
 * E = total events scanned, K = combined item events for player and opponent, U = undo events
 * (scanning `undoStack` in O(K) and splicing `completedItems` in O(C)), and C = completed item milestones
 * (O(P + F + E + K^2) worst-case when U = O(K)).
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

    const firstLegendaryItemDiffMs =
        player.firstLegendaryItem && opponent.firstLegendaryItem
            ? opponent.firstLegendaryItem.timestamp -
              player.firstLegendaryItem.timestamp
            : null;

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
        firstLegendaryItemDiffMs,
        firstCompletedItemDiffMs,
    };
}

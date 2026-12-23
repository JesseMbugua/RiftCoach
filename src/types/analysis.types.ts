import type { Position } from "./riot.types.js";

export interface PlayerDeath {
    timestamp: number;
    gameTime: string;
    victim: string;
    killer: string | null;
    assists: string[];
    position: Position | null;
}

export interface MetricComparison {
    player: number;
    opponent: number;
    difference: number;
}

export interface LaneDifferentialFrame {
    timestamp: number;
    gameTime: string;
    gold: MetricComparison;
    currentGold: MetricComparison;
    xp: MetricComparison;
    cs: MetricComparison;
}

export interface LaneDifferentialReport {
    matchId: string;
    teamPosition: string;
    player: string;
    opponent: string;
    frames: LaneDifferentialFrame[];
}

export interface KdaTimelinePoint {
    timestamp: number;
    gameTime: string;
    kills: number;
    deaths: number;
    assists: number;
    level: number | null;
}

export interface ItemMetadata {
    id: number;
    name: string;
    goldTotal: number;
    from: number[];
    into: number[];
    tags: string[];
    image: string;
    patch: string;
}

export type ItemMetadataMap = ReadonlyMap<number, ItemMetadata>;

export type ItemEventType =
    | "ITEM_PURCHASED"
    | "ITEM_SOLD"
    | "ITEM_DESTROYED"
    | "ITEM_UNDO";

export type ItemCategory =
    | "legendary"
    | "boots"
    | "component"
    | "consumable"
    | "trinket"
    | "unknown";

export interface AnalyzedItemEvent {
    timestamp: number;
    gameTime: string;
    participantId: number;
    itemId: number;
    itemName: string | null;
    image: string | null;
    eventType: ItemEventType;
    category: ItemCategory;
    isCompletedItem: boolean;
    beforeId?: number;
    afterId?: number;
}

export interface CompletedItemMilestone {
    timestamp: number;
    gameTime: string;
    itemId: number;
    itemName: string | null;
    image: string | null;
    goldTotal: number | null;
    category: "legendary" | "boots";
}

export interface InventoryItemEntry {
    itemId: number;
    count: number;
    itemName: string | null;
    image: string | null;
    category: ItemCategory;
    isCompletedItem: boolean;
}

export interface InventorySnapshot {
    timestamp: number;
    gameTime: string;
    items: InventoryItemEntry[];
}

export interface PlayerItemProgression {
    participantId: number;
    championName: string;
    events: AnalyzedItemEvent[];
    completedItems: CompletedItemMilestone[];
    firstCompletedItem: CompletedItemMilestone | null;
    firstLegendaryItem: CompletedItemMilestone | null;
}

export interface LaneItemAnalysisReport {
    matchId: string;
    gameVersion: string;
    metadataPatch: string | null;
    teamPosition: string;
    player: PlayerItemProgression;
    opponent: PlayerItemProgression;
    firstLegendaryItemDiffMs: number | null;
    firstCompletedItemDiffMs: number | null;
}

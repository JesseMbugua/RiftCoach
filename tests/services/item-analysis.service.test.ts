import { describe, expect, it } from "vitest";
import {
    analyzeLaneItemProgression,
    classifyItem,
    isCompletedItem,
    reconstructInventoryAt,
    reconstructInventoryTimeline,
} from "../../src/services/analysis.service.js";
import type { ItemMetadata, ItemMetadataMap } from "../../src/types/analysis.types.js";
import { createMatch, createParticipant } from "../fixtures/match.fixture.js";
import {
    createTimeline,
    createTimelineFrame,
} from "../fixtures/timeline.fixture.js";

function createTestMetadata(): ItemMetadataMap {
    const entries: ItemMetadata[] = [
        {
            id: 2003,
            name: "Health Potion",
            goldTotal: 50,
            from: [],
            into: [],
            tags: ["Consumable"],
            image: "2003.png",
            patch: "16.23.1",
        },
        {
            id: 3340,
            name: "Stealth Ward",
            goldTotal: 0,
            from: [],
            into: [],
            tags: ["Trinket"],
            image: "3340.png",
            patch: "16.23.1",
        },
        {
            id: 1052,
            name: "Amplifying Tome",
            goldTotal: 400,
            from: [],
            into: [3802],
            tags: ["SpellDamage"],
            image: "1052.png",
            patch: "16.23.1",
        },
        {
            id: 3802,
            name: "Lost Chapter",
            goldTotal: 1200,
            from: [1052],
            into: [2503],
            tags: ["SpellDamage", "Mana"],
            image: "3802.png",
            patch: "16.23.1",
        },
        {
            id: 2503,
            name: "Blackfire Torch",
            goldTotal: 2800,
            from: [3802],
            into: [7050], // Ornn upgrade target
            tags: ["SpellDamage", "Mana"],
            image: "2503.png",
            patch: "16.23.1",
        },
        {
            id: 3020,
            name: "Sorcerer's Shoes",
            goldTotal: 1100,
            from: [1001],
            into: [],
            tags: ["Boots"],
            image: "3020.png",
            patch: "16.23.1",
        },
        {
            id: 6657,
            name: "Rod of Ages",
            goldTotal: 2600,
            from: [3803],
            into: [],
            tags: ["Health", "Mana"],
            image: "6657.png",
            patch: "16.23.1",
        },
    ];
    return new Map(entries.map((item) => [item.id, item]));
}

describe("classifyItem and isCompletedItem", () => {
    it("separates legendary, boots, component, consumable, trinket, and unknown categories", () => {
        const metadata = createTestMetadata();
        expect(classifyItem(metadata.get(2503))).toBe("legendary");
        expect(classifyItem(metadata.get(6657))).toBe("legendary");
        expect(classifyItem(metadata.get(3020))).toBe("boots");
        expect(classifyItem(metadata.get(3802))).toBe("component");
        expect(classifyItem(metadata.get(1052))).toBe("component");
        expect(classifyItem(metadata.get(2003))).toBe("consumable");
        expect(classifyItem(metadata.get(3340))).toBe("trinket");
        expect(classifyItem(undefined)).toBe("unknown");

        expect(isCompletedItem(metadata.get(2503))).toBe(true);
        expect(isCompletedItem(metadata.get(3020))).toBe(true);
        expect(isCompletedItem(metadata.get(3802))).toBe(false);
        expect(isCompletedItem(metadata.get(2003))).toBe(false);
        expect(isCompletedItem(undefined)).toBe(false);
    });
});

describe("reconstructInventoryAt", () => {
    it("handles purchases, multiple copies, consumption, sales, and undo events", () => {
        const metadata = createTestMetadata();
        const timeline = createTimeline([
            createTimelineFrame([
                { type: "ITEM_PURCHASED", timestamp: 10000, participantId: 1, itemId: 2003 },
                { type: "ITEM_PURCHASED", timestamp: 11000, participantId: 1, itemId: 2003 },
                { type: "ITEM_DESTROYED", timestamp: 60000, participantId: 1, itemId: 2003 },
                { type: "ITEM_PURCHASED", timestamp: 255000, participantId: 1, itemId: 1052 },
                { type: "ITEM_DESTROYED", timestamp: 632000, participantId: 1, itemId: 1052 },
                { type: "ITEM_PURCHASED", timestamp: 632000, participantId: 1, itemId: 2503 },
                // Player undoes Blackfire Torch upgrade at 10:34 (real Riot emits single ITEM_UNDO with beforeId=2503, afterId=0)
                { type: "ITEM_UNDO", timestamp: 634000, participantId: 1, beforeId: 2503, afterId: 0 },
                // Player sells Health Potion and immediately undoes the sale
                { type: "ITEM_SOLD", timestamp: 640000, participantId: 1, itemId: 2003 },
                { type: "ITEM_UNDO", timestamp: 641000, participantId: 1, beforeId: 0, afterId: 2003 },
                // Later buys Sorcerer's Shoes
                { type: "ITEM_PURCHASED", timestamp: 800000, participantId: 1, itemId: 3020 },
            ]),
        ]);

        // At 00:30: 2 Health Potions
        const early = reconstructInventoryAt(timeline, 1, 30000, metadata);
        expect(early).toEqual([
            expect.objectContaining({ itemId: 2003, count: 2, itemName: "Health Potion" }),
        ]);

        // At 11:45 (705000 ms): 1 Health Potion + Amplifying Tome (NOT undone Blackfire Torch!)
        const atDeath = reconstructInventoryAt(timeline, 1, 705000, metadata);
        expect(atDeath).toEqual([
            expect.objectContaining({ itemId: 1052, count: 1, itemName: "Amplifying Tome" }),
            expect.objectContaining({ itemId: 2003, count: 1, itemName: "Health Potion" }),
        ]);
    });

    it("restores consumed components when an upgrade purchase is undone without separate restore events (real Riot behavior)", () => {
        const metadata = createTestMetadata();
        // Mirrors real EUW1_8053663801 p=2 sequence: component destroyed + upgrade bought at same timestamp,
        // followed by a single ITEM_UNDO(beforeId=upgrade, afterId=0) with NO component restore event.
        const timeline = createTimeline([
            createTimelineFrame([
                { type: "ITEM_PURCHASED", timestamp: 100000, participantId: 1, itemId: 1052 },
                { type: "ITEM_DESTROYED", timestamp: 200000, participantId: 1, itemId: 1052 },
                { type: "ITEM_PURCHASED", timestamp: 200000, participantId: 1, itemId: 3802 },
                { type: "ITEM_UNDO", timestamp: 202000, participantId: 1, beforeId: 3802, afterId: 0 },
            ]),
        ]);

        const inventory = reconstructInventoryAt(timeline, 1, 205000, metadata);
        expect(inventory).toEqual([
            expect.objectContaining({
                itemId: 1052,
                count: 1,
                itemName: "Amplifying Tome",
            }),
        ]);
    });

    it("handles Riot beforeId=0, afterId=0 upgrade undo by reversing the last shop transaction", () => {
        const metadata = createTestMetadata();
        // Mirrors real EUW1_8073887082 p=8 sequence at t=900192.
        const timeline = createTimeline([
            createTimelineFrame([
                { type: "ITEM_PURCHASED", timestamp: 100000, participantId: 1, itemId: 1052 },
                { type: "ITEM_DESTROYED", timestamp: 300000, participantId: 1, itemId: 1052 },
                { type: "ITEM_PURCHASED", timestamp: 300000, participantId: 1, itemId: 3020 },
                { type: "ITEM_UNDO", timestamp: 302000, participantId: 1, beforeId: 0, afterId: 0 },
            ]),
        ]);

        const inventory = reconstructInventoryAt(timeline, 1, 305000, metadata);
        expect(inventory).toEqual([
            expect.objectContaining({ itemId: 1052, count: 1 }),
        ]);
    });

    it("preserves deterministic ordering for equal timestamps and handles unknown item IDs without fabricating metadata", () => {
        const metadata = createTestMetadata();
        const timeline = createTimeline([
            createTimelineFrame([
                { type: "ITEM_PURCHASED", timestamp: 100000, participantId: 1, itemId: 999999 },
                { type: "ITEM_SOLD", timestamp: 100000, participantId: 1, itemId: 999999 },
                { type: "ITEM_PURCHASED", timestamp: 100000, participantId: 1, itemId: 888888 },
            ]),
        ]);

        const inventory = reconstructInventoryAt(timeline, 1, 100000, metadata);
        expect(inventory).toEqual([
            {
                itemId: 888888,
                count: 1,
                itemName: null,
                image: null,
                category: "unknown",
                isCompletedItem: false,
            },
        ]);
    });
});

describe("reconstructInventoryTimeline", () => {
    it("reconstructs inventory snapshots across multiple frames via moving pointer", () => {
        const metadata = createTestMetadata();
        const timeline = createTimeline([
            createTimelineFrame([
                { type: "ITEM_PURCHASED", timestamp: 300000, participantId: 1, itemId: 1052 },
                { type: "ITEM_SOLD", timestamp: 600000, participantId: 1, itemId: 1052 },
                { type: "ITEM_PURCHASED", timestamp: 720000, participantId: 1, itemId: 3020 },
            ]),
        ]);

        const snapshots = reconstructInventoryTimeline(
            timeline,
            1,
            [
                { timestamp: 0, gameTime: "00:00" },
                { timestamp: 480000, gameTime: "08:00" },
                { timestamp: 720000, gameTime: "12:00" },
            ],
            metadata,
        );

        expect(snapshots[0]?.items).toEqual([]);
        expect(snapshots[1]?.items).toEqual([
            expect.objectContaining({ itemId: 1052, count: 1 }),
        ]);
        expect(snapshots[2]?.items).toEqual([
            expect.objectContaining({ itemId: 3020, count: 1, isCompletedItem: true }),
        ]);
    });
});

describe("analyzeLaneItemProgression", () => {
    it("compares player and opponent completed item timings and excludes undone completions", () => {
        const metadata = createTestMetadata();
        const veigar = createParticipant({
            puuid: "puuid-veigar",
            participantId: 3,
            championName: "Veigar",
            teamId: 100,
            teamPosition: "MIDDLE",
        });
        const anivia = createParticipant({
            puuid: "puuid-anivia",
            participantId: 8,
            championName: "Anivia",
            teamId: 200,
            teamPosition: "MIDDLE",
        });
        const match = createMatch([veigar, anivia]);
        const timeline = createTimeline([
            createTimelineFrame([
                // Veigar buys & immediately undoes Blackfire Torch at 09:00
                { type: "ITEM_PURCHASED", timestamp: 540000, participantId: 3, itemId: 2503 },
                { type: "ITEM_UNDO", timestamp: 542000, participantId: 3, beforeId: 2503, afterId: 0 },
                // Veigar actually completes Blackfire Torch at 10:36 (636000)
                { type: "ITEM_PURCHASED", timestamp: 636000, participantId: 3, itemId: 2503 },
                // Anivia completes Rod of Ages at 12:18 (738000) -> 102000ms later
                { type: "ITEM_PURCHASED", timestamp: 738000, participantId: 8, itemId: 6657 },
            ]),
        ]);

        const matchSnapshot = structuredClone(match);
        const timelineSnapshot = structuredClone(timeline);

        const report = analyzeLaneItemProgression(
            match,
            timeline,
            "puuid-veigar",
            metadata,
            "16.23.1",
        );

        expect(report.player.completedItems).toHaveLength(1);
        expect(report.player.firstCompletedItem).toEqual(
            expect.objectContaining({
                itemId: 2503,
                itemName: "Blackfire Torch",
                gameTime: "10:36",
            }),
        );
        expect(report.opponent.firstCompletedItem).toEqual(
            expect.objectContaining({
                itemId: 6657,
                itemName: "Rod of Ages",
                gameTime: "12:18",
            }),
        );
        expect(report.firstCompletedItemDiffMs).toBe(102000);
        expect(report.firstLegendaryItemDiffMs).toBe(102000);
        expect(match).toEqual(matchSnapshot);
        expect(timeline).toEqual(timelineSnapshot);
    });

    it("distinguishes first legendary timing from earlier tier-2 boots", () => {
        const metadata = createTestMetadata();
        const veigar = createParticipant({ puuid: "puuid-veigar", participantId: 3, championName: "Veigar", teamId: 100, teamPosition: "MIDDLE" });
        const anivia = createParticipant({ puuid: "puuid-anivia", participantId: 8, championName: "Anivia", teamId: 200, teamPosition: "MIDDLE" });
        const match = createMatch([veigar, anivia]);
        const timeline = createTimeline([
            createTimelineFrame([
                // Player A finishes Tier-2 boots at 07:00 (420000), Legendary at 14:00 (840000)
                { type: "ITEM_PURCHASED", timestamp: 420000, participantId: 3, itemId: 3020 },
                { type: "ITEM_PURCHASED", timestamp: 840000, participantId: 3, itemId: 2503 },
                // Player B finishes Legendary at 11:00 (660000), Tier-2 boots at 13:00 (780000)
                { type: "ITEM_PURCHASED", timestamp: 660000, participantId: 8, itemId: 6657 },
                { type: "ITEM_PURCHASED", timestamp: 780000, participantId: 8, itemId: 3020 },
            ]),
        ]);

        const report = analyzeLaneItemProgression(match, timeline, "puuid-veigar", metadata, "16.23.1");
        expect(report.firstCompletedItemDiffMs).toBe(240000); // Boots at 07:00 vs Legendary at 11:00
        expect(report.firstLegendaryItemDiffMs).toBe(-180000); // Legendary at 14:00 vs 11:00 (3m behind!)
    });

    it("removes completed-item milestones on beforeId=0, afterId=0 undo so progression matches inventory", () => {
        const metadata = createTestMetadata();
        const veigar = createParticipant({ puuid: "puuid-veigar", participantId: 3, championName: "Veigar", teamId: 100, teamPosition: "MIDDLE" });
        const anivia = createParticipant({ puuid: "puuid-anivia", participantId: 8, championName: "Anivia", teamId: 200, teamPosition: "MIDDLE" });
        const match = createMatch([veigar, anivia]);
        const timeline = createTimeline([
            createTimelineFrame([
                { type: "ITEM_PURCHASED", timestamp: 600000, participantId: 3, itemId: 2503 },
                { type: "ITEM_UNDO", timestamp: 602000, participantId: 3, beforeId: 0, afterId: 0 },
            ]),
        ]);

        const report = analyzeLaneItemProgression(match, timeline, "puuid-veigar", metadata, "16.23.1");
        const inventory = reconstructInventoryAt(timeline, 3, 605000, metadata);

        expect(inventory).toEqual([]);
        expect(report.player.completedItems).toEqual([]);
        expect(report.player.firstLegendaryItem).toBeNull();
    });

    it("throws on mismatched matchId between match and timeline", () => {
        const veigar = createParticipant({ puuid: "puuid-veigar", participantId: 3, teamId: 100, teamPosition: "MIDDLE" });
        const anivia = createParticipant({ puuid: "puuid-anivia", participantId: 8, teamId: 200, teamPosition: "MIDDLE" });
        const match = createMatch([veigar, anivia]);
        const badTimeline = createTimeline([], "OTHER_MATCH");

        expect(() =>
            analyzeLaneItemProgression(match, badTimeline, "puuid-veigar", new Map()),
        ).toThrow("Match ID mismatch");
    });
});

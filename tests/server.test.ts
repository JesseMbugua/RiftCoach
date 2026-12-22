import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createDashboardServer } from "../src/server.js";
import { createMatch, createParticipant } from "./fixtures/match.fixture.js";
import {
    createKillEvent,
    createParticipantFrame,
    createTimeline,
    createTimelineFrame,
} from "./fixtures/timeline.fixture.js";

function createTestServer() {
    const player = createParticipant({
        puuid: "puuid-shen",
        participantId: 1,
        riotIdGameName: "Groten",
        riotIdTagline: "EUW",
        championName: "Shen",
        teamId: 100,
        teamPosition: "TOP",
    });
    const support = createParticipant({
        puuid: "puuid-galio",
        participantId: 5,
        riotIdGameName: "AllySup",
        riotIdTagline: "EUW",
        championName: "Galio",
        teamId: 100,
        teamPosition: "UTILITY",
    });
    const opponent = createParticipant({
        puuid: "puuid-gp",
        participantId: 6,
        riotIdGameName: "EnemyTop",
        riotIdTagline: "EUW",
        championName: "Gangplank",
        teamId: 200,
        teamPosition: "TOP",
    });
    const match = createMatch([player, support, opponent]);
    const timeline = createTimeline([
        createTimelineFrame(
            [
                createKillEvent({
                    timestamp: 300000,
                    killerId: 1,
                    victimId: 6,
                    assistingParticipantIds: [],
                }),
                createKillEvent({
                    timestamp: 500000,
                    killerId: 6,
                    victimId: 1,
                    assistingParticipantIds: [],
                }),
                {
                    type: "ITEM_PURCHASED",
                    timestamp: 550000,
                    participantId: 1,
                    itemId: 3068,
                },
            ],
            600000,
            {
                "1": createParticipantFrame({
                    participantId: 1,
                    level: 8,
                    totalGold: 4000,
                    currentGold: 300,
                    xp: 4500,
                    minionsKilled: 65,
                }),
                "6": createParticipantFrame({
                    participantId: 6,
                    totalGold: 5100,
                    currentGold: 200,
                    xp: 5200,
                    minionsKilled: 82,
                }),
            },
        ),
    ]);

    return createDashboardServer({
        listMatches: async () => ["TEST_MATCH_1"],
        loadMatchById: async (matchId) => {
            if (matchId !== "TEST_MATCH_1") {
                const err = new Error("Not found") as NodeJS.ErrnoException;
                err.code = "ENOENT";
                throw err;
            }
            return { match, timeline };
        },
        loadDashboardHtml: async () => "<!doctype html><html><body>Dashboard</body></html>",
        getItemMetadata: async () => ({
            patch: "15.1.1",
            items: new Map([
                [
                    3068,
                    {
                        id: 3068,
                        name: "Sunfire Aegis",
                        goldTotal: 2700,
                        from: [6660],
                        into: [],
                        tags: ["Armor", "Health"],
                        image: "3068.png",
                        patch: "15.1.1",
                    },
                ],
            ]),
        }),
    });
}

describe("createDashboardServer", () => {
    let activeServer: ReturnType<typeof createDashboardServer> | null = null;

    afterEach(async () => {
        if (activeServer) {
            await new Promise<void>((resolve) => activeServer!.close(() => resolve()));
            activeServer = null;
        }
    });

    async function startServer(): Promise<string> {
        activeServer = createTestServer();
        await new Promise<void>((resolve) => activeServer!.listen(0, resolve));
        const address = activeServer.address() as AddressInfo;
        return `http://127.0.0.1:${address.port}`;
    }

    it("serves the dashboard HTML at /", async () => {
        const baseUrl = await startServer();
        const res = await fetch(`${baseUrl}/`);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain("text/html");
        expect(await res.text()).toContain("Dashboard");
    });

    it("lists available matches at GET /api/matches", async () => {
        const baseUrl = await startServer();
        const res = await fetch(`${baseUrl}/api/matches`);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ matches: ["TEST_MATCH_1"] });
    });

    it("returns players with human-readable role labels (Support for UTILITY) and team names", async () => {
        const baseUrl = await startServer();
        const res = await fetch(`${baseUrl}/api/matches/TEST_MATCH_1/players`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            players: Array<{
                championName: string;
                roleLabel: string;
                teamName: string;
            }>;
        };
        expect(body.players).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    championName: "Shen",
                    roleLabel: "Top",
                    teamName: "Blue Team",
                }),
                expect.objectContaining({
                    championName: "Galio",
                    roleLabel: "Support",
                    teamName: "Blue Team",
                }),
                expect.objectContaining({
                    championName: "Gangplank",
                    roleLabel: "Top",
                    teamName: "Red Team",
                }),
            ]),
        );
    });

    it("returns lane differential JSON for a valid match and player", async () => {
        const baseUrl = await startServer();
        const res = await fetch(
            `${baseUrl}/api/matches/TEST_MATCH_1/lane-differential?player=${encodeURIComponent("Groten#EUW")}`,
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            player: string;
            opponent: string;
            playerProfile: {
                finalKda: { kills: number; deaths: number; assists: number };
            };
            kdaTimeline: Array<{
                gameTime: string;
                kills: number;
                deaths: number;
                assists: number;
                level: number;
            }>;
            itemProgression: {
                player: { completedItems: Array<{ itemId: number; itemName: string | null }> };
            };
            inventoryTimeline: Array<{
                items: Array<{ itemId: number; count: number }>;
            }>;
            frames: Array<{ gold: { difference: number } }>;
        };
        expect(body.player).toBe("Shen");
        expect(body.opponent).toBe("Gangplank");
        expect(body.frames[0]?.gold.difference).toBe(-1100);
        expect(body.itemProgression.player.completedItems[0]).toEqual(
            expect.objectContaining({ itemId: 3068, itemName: "Sunfire Aegis" }),
        );
        expect(body.inventoryTimeline[0]?.items).toEqual([
            expect.objectContaining({ itemId: 3068, count: 1 }),
        ]);
        expect(body.playerProfile.finalKda).toEqual({
            kills: 5,
            deaths: 3,
            assists: 7,
        });
        expect(body.kdaTimeline[0]).toEqual(
            expect.objectContaining({
                gameTime: "10:00",
                kills: 1,
                deaths: 1,
                assists: 0,
                level: 8,
            }),
        );
    });

    it("returns 400 when player query parameter is missing or malformed Riot ID", async () => {
        const baseUrl = await startServer();
        const missingParam = await fetch(
            `${baseUrl}/api/matches/TEST_MATCH_1/lane-differential`,
        );
        expect(missingParam.status).toBe(400);

        const invalidRiotId = await fetch(
            `${baseUrl}/api/matches/TEST_MATCH_1/lane-differential?player=${encodeURIComponent("Bad#Riot#Id")}`,
        );
        expect(invalidRiotId.status).toBe(400);
    });

    it("returns 404 when the requested player is not in the match", async () => {
        const baseUrl = await startServer();
        const missingPlayer = await fetch(
            `${baseUrl}/api/matches/TEST_MATCH_1/lane-differential?player=nonexistent-puuid`,
        );
        expect(missingPlayer.status).toBe(404);
    });

    it("returns 404 for unknown routes or missing matches", async () => {
        const baseUrl = await startServer();
        const unknownRoute = await fetch(`${baseUrl}/api/unknown`);
        expect(unknownRoute.status).toBe(404);

        const missingMatch = await fetch(
            `${baseUrl}/api/matches/MISSING_123/lane-differential?player=puuid-shen`,
        );
        expect(missingMatch.status).toBe(404);
    });

    it("returns 405 for unsupported HTTP methods", async () => {
        const baseUrl = await startServer();
        const res = await fetch(`${baseUrl}/api/matches`, { method: "POST" });
        expect(res.status).toBe(405);
    });

    it("returns 500 without leaking internal error details on unexpected server failures", async () => {
        activeServer = createDashboardServer({
            listMatches: async () => ["CORRUPT_1"],
            loadMatchById: async () => {
                throw new SyntaxError("Unexpected token } in JSON at /secret/path");
            },
            loadDashboardHtml: async () => "",
        });
        await new Promise<void>((resolve) => activeServer!.listen(0, resolve));
        const address = activeServer.address() as AddressInfo;
        const baseUrl = `http://127.0.0.1:${address.port}`;

        const res = await fetch(
            `${baseUrl}/api/matches/CORRUPT_1/lane-differential?player=puuid-shen`,
        );
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: "Internal server error" });
    });
});

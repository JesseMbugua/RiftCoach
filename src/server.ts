import {
    createServer as createHttpServer,
    type Server,
    type ServerResponse,
} from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import dotenv from "dotenv";
import {
    InvalidPlayerIdentifierError,
    PlayerNotFoundError,
    analyzeLaneDifferential,
    analyzeLaneItemProgression,
    analyzePlayerDeaths,
    computeKdaTimeline,
    reconstructInventoryTimeline,
    resolvePlayerIdentifier,
} from "./services/analysis.service.js";
import {
    getItemMetadataForPatch,
    type ItemMetadataResult,
} from "./services/item-metadata.service.js";
import { listStoredMatches, loadMatch } from "./services/storage.service.js";
import type { ItemMetadataMap } from "./types/analysis.types.js";
import type { StoredMatch } from "./types/riot.types.js";

export interface DashboardServerDeps {
    listMatches: () => Promise<string[]>;
    loadMatchById: (matchId: string) => Promise<StoredMatch>;
    loadDashboardHtml: () => Promise<string>;
    getItemMetadata?: (gameVersion: string) => Promise<ItemMetadataResult | null>;
}

class HttpError extends Error {
    constructor(
        public readonly statusCode: number,
        message: string,
    ) {
        super(message);
        this.name = "HttpError";
    }
}

const MATCH_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_HTML_PATH = join(CURRENT_DIR, "..", "public", "index.html");

const ROLE_LABELS: Record<string, string> = {
    TOP: "Top",
    JUNGLE: "Jungle",
    MIDDLE: "Mid",
    BOTTOM: "Bot",
    UTILITY: "Support",
};

function formatRoleLabel(teamPosition: string): string {
    return ROLE_LABELS[teamPosition] ?? (teamPosition || "Unknown");
}

function formatTeamName(teamId: number): string {
    if (teamId === 100) return "Blue Team";
    if (teamId === 200) return "Red Team";
    return `Team ${teamId}`;
}

function sendJson(
    res: ServerResponse,
    statusCode: number,
    payload: unknown,
): void {
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify(payload));
}

function sendHtml(res: ServerResponse, statusCode: number, html: string): void {
    res.writeHead(statusCode, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
}

function isFileNotFoundError(error: unknown): boolean {
    return (
        error instanceof Error &&
        "code" in error &&
        (error as NodeJS.ErrnoException).code === "ENOENT"
    );
}

async function loadMatchOrThrowNotFound(
    deps: DashboardServerDeps,
    matchId: string,
): Promise<StoredMatch> {
    try {
        return await deps.loadMatchById(matchId);
    } catch (error: unknown) {
        if (isFileNotFoundError(error)) {
            throw new HttpError(404, `Match not found: ${matchId}`);
        }
        throw error;
    }
}

export function createDashboardServer(
    deps: DashboardServerDeps = {
        listMatches: listStoredMatches,
        loadMatchById: loadMatch,
        loadDashboardHtml: () => readFile(DEFAULT_HTML_PATH, "utf8"),
    },
): Server {
    return createHttpServer(async (req, res) => {
        try {
            if (req.method !== "GET") {
                sendJson(res, 405, { error: "Method not allowed" });
                return;
            }

            const url = new URL(req.url ?? "/", "http://localhost");
            const pathname = url.pathname;

            if (pathname === "/" || pathname === "/index.html") {
                const html = await deps.loadDashboardHtml();
                sendHtml(res, 200, html);
                return;
            }

            if (pathname === "/api/matches") {
                const matches = await deps.listMatches();
                sendJson(res, 200, { matches });
                return;
            }

            const playersMatch = pathname.match(
                /^\/api\/matches\/([^/]+)\/players$/,
            );
            if (playersMatch?.[1]) {
                const matchId = decodeURIComponent(playersMatch[1]);
                if (!MATCH_ID_PATTERN.test(matchId)) {
                    throw new HttpError(400, "Invalid matchId");
                }

                const stored = await loadMatchOrThrowNotFound(deps, matchId);
                const players = stored.match.info.participants.map((p) => ({
                    puuid: p.puuid,
                    riotId: `${p.riotIdGameName}#${p.riotIdTagline}`,
                    championName: p.championName,
                    teamPosition: p.teamPosition,
                    roleLabel: formatRoleLabel(p.teamPosition),
                    teamId: p.teamId,
                    teamName: formatTeamName(p.teamId),
                }));
                sendJson(res, 200, { matchId, players });
                return;
            }

            const diffMatch = pathname.match(
                /^\/api\/matches\/([^/]+)\/lane-differential$/,
            );
            if (diffMatch?.[1]) {
                const matchId = decodeURIComponent(diffMatch[1]);
                if (!MATCH_ID_PATTERN.test(matchId)) {
                    throw new HttpError(400, "Invalid matchId");
                }

                const playerParam = url.searchParams.get("player")?.trim();
                if (!playerParam) {
                    throw new HttpError(
                        400,
                        "Missing required query parameter: player",
                    );
                }

                const stored = await loadMatchOrThrowNotFound(deps, matchId);

                let targetPlayer;
                try {
                    targetPlayer = resolvePlayerIdentifier(
                        stored.match,
                        playerParam,
                    );
                } catch (error: unknown) {
                    if (error instanceof InvalidPlayerIdentifierError) {
                        throw new HttpError(400, error.message);
                    }
                    if (error instanceof PlayerNotFoundError) {
                        throw new HttpError(404, error.message);
                    }
                    throw error;
                }

                const report = analyzeLaneDifferential(
                    stored.match,
                    stored.timeline,
                    targetPlayer.puuid,
                );
                const deaths = analyzePlayerDeaths(
                    stored.match,
                    stored.timeline,
                    targetPlayer.puuid,
                );
                const kdaTimeline = computeKdaTimeline(
                    stored.timeline,
                    targetPlayer.participantId,
                    report.frames,
                );
                const metadataLoader =
                    deps.getItemMetadata ?? getItemMetadataForPatch;
                const metadataResult = await metadataLoader(
                    stored.match.info.gameVersion,
                );
                const itemMetadata: ItemMetadataMap =
                    metadataResult?.items ?? new Map();
                const metadataPatch = metadataResult?.patch ?? null;
                const itemProgression = analyzeLaneItemProgression(
                    stored.match,
                    stored.timeline,
                    targetPlayer.puuid,
                    itemMetadata,
                    metadataPatch,
                );
                const inventoryTimeline = reconstructInventoryTimeline(
                    stored.timeline,
                    targetPlayer.participantId,
                    report.frames,
                    itemMetadata,
                );

                sendJson(res, 200, {
                    ...report,
                    frameInterval: stored.timeline.info.frameInterval,
                    gameVersion: stored.match.info.gameVersion,
                    playerProfile: {
                        riotId: `${targetPlayer.riotIdGameName}#${targetPlayer.riotIdTagline}`,
                        championName: targetPlayer.championName,
                        roleLabel: formatRoleLabel(targetPlayer.teamPosition),
                        teamId: targetPlayer.teamId,
                        teamName: formatTeamName(targetPlayer.teamId),
                        finalKda: {
                            kills: targetPlayer.kills,
                            deaths: targetPlayer.deaths,
                            assists: targetPlayer.assists,
                        },
                    },
                    kdaTimeline,
                    deaths,
                    itemProgression,
                    inventoryTimeline,
                });
                return;
            }

            sendJson(res, 404, { error: "Not found" });
        } catch (error: unknown) {
            if (error instanceof HttpError) {
                sendJson(res, error.statusCode, { error: error.message });
                return;
            }

            console.error("Unexpected dashboard server error:", error);
            sendJson(res, 500, { error: "Internal server error" });
        }
    });
}

const isMainModule =
    process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
    dotenv.config();
    const port = Number(process.env.PORT || 3000);
    const host = process.env.HOST?.trim() || "127.0.0.1";
    const server = createDashboardServer();
    server.listen(port, host, () => {
        console.log(`RiftCoach dashboard running at http://${host}:${port}`);
    });
}

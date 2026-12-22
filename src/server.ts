import { createServer as createHttpServer, type Server, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import {
    analyzeLaneDifferential,
    analyzePlayerDeaths,
    findPlayer,
    findPlayerByRiotId,
} from "./services/analysis.service.js";
import { listStoredMatches, loadMatch } from "./services/storage.service.js";
import type { MatchDetails, Participant, StoredMatch } from "./types/riot.types.js";

export interface DashboardServerDeps {
    listMatches: () => Promise<string[]>;
    loadMatchById: (matchId: string) => Promise<StoredMatch>;
    loadDashboardHtml: () => Promise<string>;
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

interface KdaPoint {
    timestamp: number;
    gameTime: string;
    kills: number;
    deaths: number;
    assists: number;
    level: number;
}

function computeKdaTimeline(
    stored: StoredMatch,
    participantId: number,
    frames: Array<{ timestamp: number; gameTime: string }>,
): KdaPoint[] {
    const relevantEvents: Array<{
        timestamp: number;
        killerId?: number;
        victimId?: number;
        assistingParticipantIds?: number[];
    }> = [];
    const levelByTimestamp = new Map<number, number>();
    const participantKey = String(participantId);

    for (const frame of stored.timeline.info.frames) {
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
            level: levelByTimestamp.get(frame.timestamp) ?? 1,
        };
    });
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
    res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(payload));
}

function sendHtml(res: ServerResponse, statusCode: number, html: string): void {
    res.writeHead(statusCode, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
}

function resolvePlayer(match: MatchDetails, identifier: string): Participant {
    if (identifier.includes("#")) {
        const [gameName, tagLine, ...extra] = identifier.split("#");
        if (!gameName?.trim() || !tagLine?.trim() || extra.length > 0) {
            throw new Error(`Invalid Riot ID format "${identifier}". Expected "gameName#tagLine".`);
        }
        return findPlayerByRiotId(match, gameName, tagLine);
    }

    return findPlayer(match, identifier);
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

            const playersMatch = pathname.match(/^\/api\/matches\/([^/]+)\/players$/);
            if (playersMatch?.[1]) {
                const matchId = decodeURIComponent(playersMatch[1]);
                if (!MATCH_ID_PATTERN.test(matchId)) {
                    sendJson(res, 400, { error: "Invalid matchId" });
                    return;
                }

                const stored = await deps.loadMatchById(matchId);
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

            const diffMatch = pathname.match(/^\/api\/matches\/([^/]+)\/lane-differential$/);
            if (diffMatch?.[1]) {
                const matchId = decodeURIComponent(diffMatch[1]);
                if (!MATCH_ID_PATTERN.test(matchId)) {
                    sendJson(res, 400, { error: "Invalid matchId" });
                    return;
                }

                const playerParam = url.searchParams.get("player")?.trim();
                if (!playerParam) {
                    sendJson(res, 400, { error: "Missing required query parameter: player" });
                    return;
                }

                const stored = await deps.loadMatchById(matchId);
                const targetPlayer = resolvePlayer(stored.match, playerParam);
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
                    stored,
                    targetPlayer.participantId,
                    report.frames,
                );

                sendJson(res, 200, {
                    ...report,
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
                });
                return;
            }

            sendJson(res, 404, { error: "Not found" });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : "Internal server error";
            const isNotFound =
                error instanceof Error &&
                "code" in error &&
                (error as NodeJS.ErrnoException).code === "ENOENT";

            sendJson(res, isNotFound ? 404 : 400, { error: message });
        }
    });
}

const isMainModule =
    process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
    const port = Number(process.env.PORT ?? 3000);
    const server = createDashboardServer();
    server.listen(port, () => {
        console.log(`RiftCoach dashboard running at http://localhost:${port}`);
    });
}

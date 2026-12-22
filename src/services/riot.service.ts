import { getConfig } from "../config.js";
import {
    type MatchTimeline,
    type MatchDetails,
    type RiotAccount,
} from "../types/riot.types.js";

async function riotFetch<T>(apiUrl: string): Promise<T> {
    const { apiKey } = getConfig();
    const response = await fetch(apiUrl, {
        method: "GET",
        headers: {
            "X-Riot-Token": apiKey,
        },
    });
    if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
    }

    const data: T = await response.json();
    return data;
}

export async function getAccount(
    gameName: string,
    tagLine: string,
): Promise<RiotAccount> {
    const { region } = getConfig();
    const encodedName = encodeURIComponent(gameName);
    const encodedTag = encodeURIComponent(tagLine);

    const apiUrl = `https://${region}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodedName}/${encodedTag}`;

    return riotFetch<RiotAccount>(apiUrl);
}

export async function getMatchIds(
    puuid: string,
    count: number = 10,
): Promise<string[]> {
    const { region } = getConfig();
    const encodedPuuid = encodeURIComponent(puuid);
    const params = new URLSearchParams({
        queue: "420",
        start: "0",
        count: count.toString(),
    });
    const apiUrl = `https://${region}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodedPuuid}/ids?${params.toString()}`;
    return riotFetch<string[]>(apiUrl);
}

export async function getMatchStats(matchId: string): Promise<MatchDetails> {
    const { region } = getConfig();
    const encodedMatchId = encodeURIComponent(matchId);
    const apiUrl = `https://${region}.api.riotgames.com/lol/match/v5/matches/${encodedMatchId}`;
    return riotFetch<MatchDetails>(apiUrl);
}

export async function getMatchTimeline(
    matchId: string,
): Promise<MatchTimeline> {
    const { region } = getConfig();
    const encodedMatchId = encodeURIComponent(matchId);
    const apiUrl = `https://${region}.api.riotgames.com/lol/match/v5/matches/${encodedMatchId}/timeline`;
    return riotFetch<MatchTimeline>(apiUrl);
}

import dotenv from "dotenv";

export interface ConfiguredAccount {
    gameName: string;
    tagLine: string;
}

export interface RiotConfig {
    apiKey: string;
    region: string;
    accounts: ConfiguredAccount[];
}

let cachedConfig: RiotConfig | null = null;

/**
 * Lazily loads and validates Riot API configuration from environment variables.
 * Time complexity: O(A) on first call where A is the number of entries in RIOT_ACCOUNTS; O(1) on subsequent cached calls.
 */
export function getConfig(): RiotConfig {
    if (cachedConfig) {
        return cachedConfig;
    }

    dotenv.config();

    const apiKey = process.env.RIOT_API_KEY;
    const region = process.env.RIOT_REGION ?? "europe";
    const rawAccounts = process.env.RIOT_ACCOUNTS;

    if (!apiKey) {
        throw new Error("RIOT_API_KEY is missing");
    }

    if (!rawAccounts) {
        throw new Error("RIOT_ACCOUNTS is missing");
    }

    const accounts = rawAccounts.split(",").map((account) => {
        const [gameName, tagLine, ...extra] = account.trim().split("#");
        const trimmedName = gameName?.trim();
        const trimmedTag = tagLine?.trim();

        if (!trimmedName || !trimmedTag || extra.length > 0) {
            throw new Error(`Invalid Riot ID: ${account}`);
        }

        return { gameName: trimmedName, tagLine: trimmedTag };
    });

    cachedConfig = {
        apiKey,
        region,
        accounts,
    };

    return cachedConfig;
}

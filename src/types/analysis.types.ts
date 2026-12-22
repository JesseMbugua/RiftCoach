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

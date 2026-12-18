import type { Position } from "./riot.types.js";

export interface PlayerDeath {
    timestamp: number;
    gameTime: string;
    victim: string;
    killer: string | null;
    assists: string[];
    position: Position | null;
}

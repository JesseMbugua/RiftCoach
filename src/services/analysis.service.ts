export {
    InvalidPlayerIdentifierError,
    PlayerNotFoundError,
    findLaneOpponent,
    findPlayer,
    findPlayerByRiotId,
    resolvePlayerIdentifier,
} from "./player.service.js";
export { analyzePlayerDeaths } from "./death-analysis.service.js";
export { analyzeLaneDifferential } from "./lane-differential.service.js";
export { computeKdaTimeline } from "./kda-timeline.service.js";
export type {
    KdaTimelinePoint,
    LaneDifferentialFrame,
    LaneDifferentialReport,
    MetricComparison,
    PlayerDeath,
} from "../types/analysis.types.js";

/**
 * Formats a match timestamp in milliseconds into zero-padded MM:SS game time.
 * Time complexity: O(1).
 */
export function formatGameTime(timestampMs: number): string {
    const clampedMs = Math.max(0, timestampMs);
    const totalSeconds = Math.floor(clampedMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

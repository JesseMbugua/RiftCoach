import { describe, expect, it } from "vitest";
import { formatGameTime } from "../../src/utils/time.utils.js";

describe("formatGameTime", () => {
    it("formats zero milliseconds as 00:00", () => {
        expect(formatGameTime(0)).toBe("00:00");
    });

    it("pads single-digit minutes and seconds with leading zeros", () => {
        expect(formatGameTime(5000)).toBe("00:05");
        expect(formatGameTime(65000)).toBe("01:05");
    });

    it("formats standard match timestamps accurately", () => {
        expect(formatGameTime(584000)).toBe("09:44");
        expect(formatGameTime(792000)).toBe("13:12");
    });

    it("truncates sub-second milliseconds without rounding up", () => {
        expect(formatGameTime(59999)).toBe("00:59");
    });

    it("supports matches longer than 60 minutes", () => {
        expect(formatGameTime(3661000)).toBe("61:01");
    });

    it("clamps negative timestamps to 00:00", () => {
        expect(formatGameTime(-1500)).toBe("00:00");
    });
});

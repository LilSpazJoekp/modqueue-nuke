import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {logDuration} from "../../src/server/utils/timing.js";

describe("timing", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, "log").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("logs how long a task took and returns its result", async () => {
        const result = await logDuration("Loading", async () => {
            vi.advanceTimersByTime(120);
            return "done";
        });

        expect(result).toBe("done");
        expect(console.log).toHaveBeenCalledExactlyOnceWith("Loading took 120ms");
    });

    it("logs how long a failed task took", async () => {
        await expect(logDuration("Loading", async () => {
            throw new Error("unavailable");
        })).rejects.toThrow("unavailable");

        expect(console.log).toHaveBeenCalledExactlyOnceWith("Loading took 0ms");
    });
});

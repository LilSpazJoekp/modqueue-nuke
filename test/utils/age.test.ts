import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {formatAge} from "../../src/server/utils/age.js";

const now = new Date("2026-09-17T12:00:00Z");
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("age formatting", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(now);
    });

    afterEach(() => vi.useRealTimers());

    it.each([
        [0, "0 seconds ago"],
        [1.5, "1 second ago"],
        [59, "59 seconds ago"],
        [MINUTE, "1 minute ago"],
        [HOUR - 1, "59 minutes ago"],
        [HOUR + 30 * MINUTE, "1 hour ago"],
        [DAY, "1 day ago"],
        [DAY + 2 * HOUR, "1 day, 2 hours ago"],
        [2 * DAY + 2 * HOUR, "2 days ago"],
    ])("formats %d seconds as %s", (seconds, expected) => {
        expect(formatAge(new Date(now.getTime() - seconds * 1000))).toBe(expected);
    });
});

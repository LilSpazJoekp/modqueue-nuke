import {beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", async () => ({redis: (await import("../helpers/redis.js")).makeRedis()}));

import {redis} from "@devvit/web/server";
import {storeScan, takeStoredScan} from "../../src/server/services/storedMatches.js";
import type {StoredScan} from "../../src/server/services/storedMatches.js";

function makeScan(checkedCount: number): StoredScan {
    return {checkedCount, values: {}, matches: {t3_a: {actions: ["Remove"], author: "alice", approvedAt: 0}}};
}

describe("stored scan", () => {
    beforeEach(() => (redis as unknown as { clear: () => void }).clear());

    it("returns the moderator's last scan once", async () => {
        await storeScan("t2_mod", makeScan(1));
        await storeScan("t2_mod", makeScan(2));

        await expect(takeStoredScan("t2_mod")).resolves.toEqual(makeScan(2));
        await expect(takeStoredScan("t2_mod")).resolves.toBeUndefined();
    });

    it("keeps moderators' scans separate", async () => {
        await storeScan("t2_mod", makeScan(1));

        await expect(takeStoredScan("t2_other")).resolves.toBeUndefined();
    });
});

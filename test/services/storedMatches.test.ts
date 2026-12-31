import {beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", () => ({redis: {get: vi.fn(), set: vi.fn()}}));

import {redis} from "@devvit/web/server";
import {getStoredMatches, storeMatches} from "../../src/server/services/storedMatches.js";
import {makeComment, makePost} from "../helpers/items.js";

let stored: Map<string, string>;

describe("stored matches", () => {
    beforeEach(() => {
        stored = new Map();
        vi.mocked(redis.get).mockImplementation(async (key) => stored.get(key));
        vi.mocked(redis.set).mockImplementation(async (key, value) => {
            stored.set(key, value);
            return "OK";
        });
    });

    it("returns the IDs that were stored for the moderator", async () => {
        await storeMatches("t2_mod", {
            Remove: [makePost(), makeComment()], Approve: [makePost({id: "t3_ok"})], IgnoreReports: [],
        });

        expect(Object.fromEntries(stored)).toEqual({
            t2_mod_itemsToRemove: "t3_post1,t1_comment1",
            t2_mod_itemsToApprove: "t3_ok",
            t2_mod_itemsToIgnoreReports: "",
        });
        await expect(getStoredMatches("t2_mod")).resolves.toEqual({
            Remove: ["t3_post1", "t1_comment1"], Approve: ["t3_ok"], IgnoreReports: [],
        });
    });

    it("replaces the previous scan", async () => {
        await storeMatches("t2_mod", {Remove: [makePost()], Approve: [makePost()], IgnoreReports: [makePost()]});
        await storeMatches("t2_mod", {Remove: [makeComment()], Approve: [], IgnoreReports: []});

        await expect(getStoredMatches("t2_mod")).resolves.toEqual({
            Remove: ["t1_comment1"], Approve: [], IgnoreReports: [],
        });
    });

    it("keeps moderators' scans separate", async () => {
        await storeMatches("t2_mod", {Remove: [makePost()], Approve: [], IgnoreReports: []});

        await expect(getStoredMatches("t2_other")).resolves.toEqual({Remove: [], Approve: [], IgnoreReports: []});
    });
});

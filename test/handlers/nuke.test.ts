import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

const {context} = vi.hoisted(() => ({context: {userId: "t2_mod" as string | undefined}}));
vi.mock("@devvit/web/server", () => ({context}));
vi.mock("../../src/server/services/nuke.js", () => ({nukeItems: vi.fn()}));
vi.mock("../../src/server/services/storedMatches.js", () => ({getStoredMatches: vi.fn()}));

import {handleNukeForm} from "../../src/server/handlers/nuke.js";
import {nukeItems} from "../../src/server/services/nuke.js";
import {getStoredMatches} from "../../src/server/services/storedMatches.js";
import type {ByNukeAction, RedditItemId} from "../../src/server/types.js";

describe("nuke form", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        context.userId = "t2_mod";
    });

    afterEach(() => vi.restoreAllMocks());

    it("nukes the moderator's stored matches and reports the outcome", async () => {
        const matches: ByNukeAction<RedditItemId[]> = {Remove: ["t3_a", "t1_b"], Approve: [], IgnoreReports: []};
        const none = {postCount: 0, commentCount: 0, failedCount: 0};
        vi.mocked(getStoredMatches).mockResolvedValue(matches);
        vi.mocked(nukeItems).mockResolvedValue({
            Remove: {postCount: 1, commentCount: 0, failedCount: 1}, Approve: none, IgnoreReports: none,
        });

        await expect(handleNukeForm()).resolves.toEqual({
            showToast: {
                text: "Successfully removed 1 item (Post: 1). Failed to remove 1 items",
                appearance: "neutral",
            },
        });
        expect(getStoredMatches).toHaveBeenCalledExactlyOnceWith("t2_mod");
        expect(nukeItems).toHaveBeenCalledExactlyOnceWith(matches);
    });

    it("rejects without a user", async () => {
        context.userId = undefined;

        await expect(handleNukeForm()).rejects.toThrow("userId is required");
        expect(nukeItems).not.toHaveBeenCalled();
    });
});

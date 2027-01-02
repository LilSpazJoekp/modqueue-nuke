import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", () => ({
    reddit: {approve: vi.fn(), getCommentById: vi.fn(), getPostById: vi.fn(), remove: vi.fn()},
    settings: {get: vi.fn()},
}));

import {reddit, settings} from "@devvit/web/server";
import {countOutcomes, nukeItems} from "../../src/server/services/nuke.js";
import type {Matches, NukeAction, RedditItemId} from "../../src/server/types.js";

const none = {postCount: 0, commentCount: 0, failedCount: 0};

function makeMatches(actions: Record<RedditItemId, NukeAction[]>): Matches {
    return Object.fromEntries(Object.entries(actions).map(
        ([id, itemActions]) => [id, {actions: itemActions, author: "alice", approvedAt: 0}],
    ));
}

describe("nuke", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(settings.get).mockResolvedValue(2);
    });

    afterEach(() => vi.restoreAllMocks());

    it("does nothing without items", async () => {
        expect(countOutcomes(await nukeItems({}))).toEqual({
            Remove: none, Approve: none, IgnoreReports: none,
        });
        expect(reddit.remove).not.toHaveBeenCalled();
        expect(reddit.approve).not.toHaveBeenCalled();
    });

    it("takes the matching action on each item", async () => {
        const ignorePostReports = vi.fn();
        const ignoreCommentReports = vi.fn();
        vi.mocked(reddit.getPostById).mockResolvedValue({ignoreReports: ignorePostReports} as never);
        vi.mocked(reddit.getCommentById).mockResolvedValue({ignoreReports: ignoreCommentReports} as never);

        const results = countOutcomes(await nukeItems(makeMatches({
            t3_a: ["Remove"], t1_b: ["Remove"], t1_c: ["Remove"],
            t3_d: ["Approve", "IgnoreReports"], t1_e: ["IgnoreReports"],
        })));

        expect(results).toEqual({
            Remove: {postCount: 1, commentCount: 2, failedCount: 0},
            Approve: {postCount: 1, commentCount: 0, failedCount: 0},
            IgnoreReports: {postCount: 1, commentCount: 1, failedCount: 0},
        });
        // The second argument marks the item as spam.
        expect(vi.mocked(reddit.remove).mock.calls).toEqual([["t3_a", false], ["t1_b", false], ["t1_c", false]]);
        expect(vi.mocked(reddit.approve).mock.calls).toEqual([["t3_d"]]);
        expect(ignorePostReports).toHaveBeenCalledOnce();
        expect(ignoreCommentReports).toHaveBeenCalledOnce();
    });

    it("retries an item that fails", async () => {
        vi.mocked(reddit.remove).mockRejectedValueOnce(new Error("rate limited"));

        const {Remove} = countOutcomes(await nukeItems(makeMatches({t1_flaky: ["Remove"]})));

        expect(Remove).toEqual({postCount: 0, commentCount: 1, failedCount: 0});
        expect(reddit.remove).toHaveBeenCalledTimes(2);
    });

    it.each([
        {retryLimit: 2, attempts: 2},
        {retryLimit: undefined, attempts: 3},
        {retryLimit: 0, attempts: 3},
    ])("gives up after $attempts attempts with a retry limit of $retryLimit", async ({retryLimit, attempts}) => {
        vi.mocked(settings.get).mockResolvedValue(retryLimit);
        vi.mocked(reddit.remove).mockImplementation(async (id) => {
            if (id === "t1_broken") {
                throw new Error("nope");
            }
        });

        const outcomes = await nukeItems(makeMatches({t1_broken: ["Remove"], t3_a: ["Remove"]}));

        expect(outcomes.t1_broken).toEqual({done: [], failed: ["Remove"]});
        expect(countOutcomes(outcomes).Remove).toEqual({postCount: 1, commentCount: 0, failedCount: 1});
        expect(vi.mocked(reddit.remove).mock.calls.filter(([id]) => id === "t1_broken")).toHaveLength(attempts);
    });
});

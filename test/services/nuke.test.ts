import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", () => ({
    reddit: {approve: vi.fn(), getCommentById: vi.fn(), getPostById: vi.fn(), remove: vi.fn()},
    settings: {get: vi.fn()},
}));

import {reddit, settings} from "@devvit/web/server";
import {nukeItems} from "../../src/server/services/nuke.js";

const none = {postCount: 0, commentCount: 0, failedCount: 0};

describe("nuke", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(settings.get).mockResolvedValue(2);
    });

    afterEach(() => vi.restoreAllMocks());

    it("does nothing without items", async () => {
        await expect(nukeItems({Remove: [], Approve: [], IgnoreReports: []})).resolves.toEqual({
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

        const results = await nukeItems({
            Remove: ["t3_a", "t1_b", "t1_c"], Approve: ["t3_d"], IgnoreReports: ["t3_d", "t1_e"],
        });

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

        const {Remove} = await nukeItems({Remove: ["t1_flaky"], Approve: [], IgnoreReports: []});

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

        const {Remove} = await nukeItems({Remove: ["t1_broken", "t3_a"], Approve: [], IgnoreReports: []});

        expect(Remove).toEqual({postCount: 1, commentCount: 0, failedCount: 1});
        expect(vi.mocked(reddit.remove).mock.calls.filter(([id]) => id === "t1_broken")).toHaveLength(attempts);
    });
});

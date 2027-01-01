import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", () => ({reddit: {getModerators: vi.fn(), getModQueue: vi.fn()}}));

import {reddit} from "@devvit/web/server";
import {scanModqueue} from "../../src/server/services/modqueue.js";
import type {ControlPanelValues, RedditItem} from "../../src/server/types.js";
import {makeComment, makePost} from "../helpers/items.js";
import {makeListing} from "../helpers/listing.js";

const getModQueue = vi.mocked(reddit.getModQueue as (options: { type: string; limit?: number }) => unknown);

let posts: RedditItem[];
let comments: RedditItem[];

function scan(values: ControlPanelValues = {}, signal = new AbortController().signal) {
    return scanModqueue("test", values.itemType?.[0] ?? "all", values, signal);
}

describe("modqueue scan", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        posts = [makePost()];
        comments = [makeComment()];
        vi.mocked(reddit.getModerators).mockReturnValue({all: async () => [{username: "a_mod"}]} as never);
        getModQueue.mockImplementation(({type, limit}) => makeListing([type === "post" ? posts : comments], {limit}));
    });

    afterEach(() => vi.restoreAllMocks());

    it("matches everything for removal without filters", async () => {
        await expect(scan()).resolves.toEqual({
            checkedCount: 2,
            stoppedEarly: false,
            matches: {Remove: [...comments, ...posts], Approve: [], IgnoreReports: []},
        });
    });

    it.each([
        {itemType: "all", types: ["comment", "post"]},
        {itemType: "post", types: ["post"]},
        {itemType: "comment", types: ["comment"]},
    ] as const)("loads only the $itemType listing", async ({itemType, types}) => {
        await scan({itemType: [itemType]});

        expect(getModQueue.mock.calls).toEqual(types.map((type) => [{type, subreddit: "test"}]));
    });

    it.each([
        {scanLimit: 5, options: {type: "post", subreddit: "test", limit: 5}},
        {scanLimit: 0, options: {type: "post", subreddit: "test"}},
        {scanLimit: -1, options: {type: "post", subreddit: "test"}},
    ])("applies a scan limit of $scanLimit", async ({scanLimit, options}) => {
        await scan({itemType: ["post"], scanLimit});

        expect(getModQueue).toHaveBeenCalledExactlyOnceWith(options);
    });

    it("counts skipped items as checked", async () => {
        posts = [makePost({score: 1}), makePost({id: "t3_post2", score: 9})];

        const {checkedCount, matches} = await scan({itemType: ["post"], checkScore: true, maxScore: 5});

        expect(checkedCount).toBe(2);
        expect(matches.Remove).toEqual([posts[0]]);
    });

    it("excludes items from the subreddit's moderators", async () => {
        posts = [makePost({authorName: "a_mod"})];

        const {matches} = await scan({ignoreModerator: true});

        expect(matches.Remove).toEqual(comments);
        expect(reddit.getModerators).toHaveBeenCalledExactlyOnceWith({subredditName: "test"});
    });

    it("only loads the moderators when they are ignored", async () => {
        await scan();

        expect(reddit.getModerators).not.toHaveBeenCalled();
    });

    it("loads every page", async () => {
        const pages = [[makePost()], [], [makePost({id: "t3_post2"})]];
        getModQueue.mockReturnValue(makeListing(pages));

        const {checkedCount, stoppedEarly, matches} = await scan({itemType: ["post"]});

        expect(checkedCount).toBe(2);
        expect(stoppedEarly).toBe(false);
        expect(matches.Remove).toEqual(pages.flat());
    });

    it("doesn't go past the scan limit", async () => {
        const pages = [[makePost(), makePost({id: "t3_post2"})], [makePost({id: "t3_post3"})]];
        getModQueue.mockReturnValue(makeListing(pages, {limit: 1}));

        const {checkedCount, stoppedEarly} = await scan({itemType: ["post"], scanLimit: 1});

        expect(checkedCount).toBe(1);
        expect(stoppedEarly).toBe(false);
    });

    it("keeps the loaded pages when aborted during a request", async () => {
        const controller = new AbortController();
        getModQueue.mockReturnValue(makeListing([posts, [makePost({id: "t3_post2"})]], {
            loadPage: async (page) => {
                if (page === 1) {
                    controller.abort();
                    await new Promise(() => {});
                }
            },
        }));

        const result = await scan({itemType: ["post"]}, controller.signal);

        expect(result).toEqual({
            checkedCount: 1,
            stoppedEarly: true,
            matches: {Remove: posts, Approve: [], IgnoreReports: []},
        });
    });

    it("loads nothing when already aborted", async () => {
        await expect(scan({}, AbortSignal.abort())).resolves.toMatchObject({checkedCount: 0, stoppedEarly: true});
    });

    it("fails when a page can't be loaded", async () => {
        getModQueue.mockReturnValue(makeListing([posts], {
            loadPage: async () => {
                throw new Error("unavailable");
            },
        }));

        await expect(scan({itemType: ["post"]})).rejects.toThrow("unavailable");
    });

    describe("previously approved items", () => {
        beforeEach(() => {
            posts = [makePost({isApproved: () => true})];
            comments = [makeComment({isApproved: () => true})];
        });

        it("are removed by default", async () => {
            expect((await scan()).matches.Remove).toEqual([...comments, ...posts]);
        });

        it("can be ignored", async () => {
            const {matches} = await scan({ignorePreviouslyApproved: true});

            expect(matches).toEqual({Remove: [], Approve: [], IgnoreReports: []});
        });

        it("can be re-approved", async () => {
            const {matches} = await scan({reapprovePreviouslyApproved: true});

            expect(matches).toEqual({Remove: [], Approve: [...comments, ...posts], IgnoreReports: []});
        });

        it("can have reports ignored on posts only", async () => {
            const {matches} = await scan({ignoreReportsPreviouslyApproved: true});

            expect(matches).toEqual({Remove: [], Approve: [], IgnoreReports: posts});
        });
    });
});

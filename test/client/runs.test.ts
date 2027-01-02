import {describe, expect, it, vi} from "vitest";

import type {NukeSummary, ScanSummary} from "../../src/shared/api.js";
import {RequestError} from "../../src/client/api.js";
import {buildSeries, groupByPeriod} from "../../src/client/chart.js";
import {filterByText} from "../../src/client/search.js";
import {describeFilters} from "../../src/client/filters.js";
import {describeActions, runToEnd} from "../../src/client/runs.js";

const progress = (checkedCount: number, finishedAt?: number) => ({checkedCount, finishedAt}) as ScanSummary;
const signal = new AbortController().signal;

describe("running to the end", () => {
    it("continues until it's finished, through failed requests", async () => {
        const continueRun = vi.fn<() => Promise<ScanSummary>>()
            .mockResolvedValueOnce(progress(100))
            .mockRejectedValueOnce(new RequestError("timed out", 504))
            .mockResolvedValueOnce(progress(200, 1));
        const onProgress = vi.fn();

        await runToEnd(continueRun, onProgress, signal, 0);

        expect(onProgress.mock.calls.map(([{checkedCount}]) => checkedCount)).toEqual([100, 200]);
    });

    it("gives up after five failures in a row, or one that can't be retried", async () => {
        const failing = vi.fn(() => Promise.reject(new Error("offline")));
        const gone = vi.fn(() => Promise.reject(new RequestError("gone", 404)));

        await expect(runToEnd(failing, () => {}, signal, 0)).rejects.toThrow("offline");
        await expect(runToEnd(gone, () => {}, signal, 0)).rejects.toThrow("gone");

        expect(failing).toHaveBeenCalledTimes(5);
        expect(gone).toHaveBeenCalledOnce();
    });

    it("stops when aborted", async () => {
        const controller = new AbortController();
        const continueRun = vi.fn(async () => progress(1));

        await runToEnd(continueRun, () => controller.abort(), controller.signal, 0);

        expect(continueRun).toHaveBeenCalledOnce();
    });
});

it("describes what happens to the items", () => {
    const none = {postCount: 0, commentCount: 0};
    expect(describeActions(
        {Remove: {postCount: 1, commentCount: 2}, Approve: none, IgnoreReports: {postCount: 3, commentCount: 0}},
        {Remove: "remove", Approve: "re-approve", IgnoreReports: "ignore reports on"},
    )).toBe("remove 1 post and 2 comments and ignore reports on 3 posts");
});

it("only describes the filters that had an effect", () => {
    expect(describeFilters({
        itemType: ["post"], checkScore: true, maxScore: 0, minAge: 5, useRegex: true, ignoreSticky: true, scanLimit: 0,
    })).toEqual([["Item Type", "Posts"], ["Maximum Score", "0"], ["Ignore Sticky Posts", "On"]]);
});

it("describes the author filter unless it's blank", () => {
    expect(describeFilters({authors: "spammer\nu/another"})).toContainEqual(["Authors", "spammer\nu/another"]);
    expect(describeFilters({}).map(([label]) => label)).not.toContain("Authors");
});

const now = new Date(2026, 11, 31, 12);

function makeNuke(date: Date, createdBy = "a_mod", postCount = 1, commentCount = 1) {
    return {createdAt: date.getTime(), createdBy, results: {Remove: {postCount, commentCount}}} as NukeSummary;
}

describe("grouping by period", () => {
    it.each([{days: 30, periods: 30}, {days: 90, periods: 13}])("has $periods periods for $days days", ({days, periods}) => {
        const groups = groupByPeriod([makeNuke(now), makeNuke(new Date(2026, 11, 2))], days, now);

        expect(groups).toHaveLength(periods);
        expect(groups.at(-1)!.nukes).toHaveLength(1);
        expect(groups.flatMap(({nukes}) => nukes)).toHaveLength(2);
    });

    it("has every month since the first nuke for all time", () => {
        const groups = groupByPeriod([makeNuke(new Date(2026, 9, 31)), makeNuke(now)], 0, now);

        expect(groups.map(({nukes}) => nukes.length)).toEqual([1, 0, 1]);
    });
});

describe("splitting the chart", () => {
    const periods = groupByPeriod([
        makeNuke(new Date(2026, 10, 15), "alice", 5, 0),
        makeNuke(now, "alice", 0, 2),
        makeNuke(now, "bob", 1, 20),
    ], 0, now);

    it("splits everyone's removals by comments and posts", () => {
        expect(buildSeries(periods, "type", "posts")).toEqual([
            {name: "Comments", slot: 0, total: 22, counts: [0, 22]},
            {name: "Posts", slot: 1, total: 6, counts: [5, 1]},
        ]);
    });

    it.each([
        {counted: "all", bob: [0, 21], alice: [5, 2]},
        {counted: "comments", bob: [0, 20], alice: [0, 2]},
        {counted: "posts", bob: [0, 1], alice: [5, 0]},
    ] as const)("splits $counted by moderator, who keep their color", ({counted, bob, alice}) => {
        expect(buildSeries(periods, "moderator", counted)).toMatchObject([
            {name: "u/bob", slot: 0, counts: bob}, {name: "u/alice", slot: 1, counts: alice},
        ]);
    });

    it("tells the comments and posts of each moderator apart when it counts both", () => {
        const getPostCounts = (counted: "all" | "comments") => (
            buildSeries(periods, "moderator", counted).map(({postCounts}) => postCounts)
        );

        expect(getPostCounts("all")).toEqual([[0, 1], [5, 0]]);
        expect(getPostCounts("comments")).toEqual([undefined, undefined]);
    });

    it("groups the moderators it has no color for", () => {
        const nukes = Array.from({length: 10}, (_, index) => makeNuke(now, `mod${index}`, 10 - index, 0));

        const series = buildSeries(groupByPeriod(nukes, 0, now), "moderator", "all");

        expect(series).toHaveLength(8);
        expect(series.at(-1)).toMatchObject({name: "3 others", slot: 8, total: 6});
    });
});

describe("searching a list", () => {
    const titles = ["Weekly discussion thread", "Thread about parking", "u/Spam_Bot"];

    it.each([
        {search: " ", found: titles},
        {search: "spam_bot", found: ["u/Spam_Bot"]},
        {search: "thread WEEKLY ", found: ["Weekly discussion thread"]},
        {search: "nothing", found: []},
    ])("finds $found.length for '$search'", ({search, found}) => {
        expect(filterByText(titles, search, (title) => title)).toEqual(found);
    });
});

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

const {context} = vi.hoisted(() => ({
    context: {subredditName: "test", userId: "t2_mod" as string | undefined, username: "a_mod"},
}));
vi.mock("@devvit/web/server", async () => ({
    context,
    redis: (await import("../helpers/redis.js")).makeRedis(),
    reddit: {
        approve: vi.fn(), getCurrentSubreddit: vi.fn(), getModerators: vi.fn(), getModQueue: vi.fn(), remove: vi.fn(),
    },
    settings: {get: vi.fn()},
}));

import {reddit, redis} from "@devvit/web/server";
import type {Analytics, NukeDetail, NukeSummary, Runs, ScanDetail, ScanSummary} from "../../src/shared/api.js";
import {createApp} from "../../src/server/app.js";
import {recordFormNuke} from "../../src/server/services/nukes.js";
import type {ControlPanelValues, RedditItem} from "../../src/server/types.js";
import {makeComment, makePost} from "../helpers/items.js";
import {makeModqueue} from "../helpers/modqueue.js";
import type {makeRedis} from "../helpers/redis.js";

const fakeRedis = redis as unknown as ReturnType<typeof makeRedis>;
const START = new Date("2026-12-01T12:00:00Z");

let items: RedditItem[];

async function call<T>(path: string, body?: object) {
    const response = await createApp().request(path, body && {
        method: "POST", body: JSON.stringify(body), headers: {"Content-Type": "application/json"},
    });
    return {status: response.status, body: await response.json() as T};
}

async function startScan(values: ControlPanelValues = {itemType: ["all"]}) {
    return (await call<ScanSummary>("/api/scans", values)).body;
}

async function scan(values?: ControlPanelValues) {
    const {id} = await startScan(values);
    return (await call<ScanSummary>(`/api/scans/${id}/continue`, {})).body;
}

async function nuke(scanId: string) {
    const {body: {id}} = await call<NukeSummary>(`/api/scans/${scanId}/nuke`, {});
    return (await call<NukeSummary>(`/api/nukes/${id}/continue`, {})).body;
}

describe("panel API", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers({now: START, toFake: ["Date"]});
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        fakeRedis.clear();
        context.userId = "t2_mod";
        items = [
            makePost({id: "t3_p1", authorName: "alice", title: "First"}),
            makePost({id: "t3_p2", authorName: "bob"}),
            makePost({id: "t3_p3", authorName: "bob"}),
            makeComment({id: "t1_c1", authorName: "bob", postId: "t3_p1"}),
            makeComment({id: "t1_c2", authorName: "bob", postId: "t3_p1"}),
            makeComment({id: "t1_c3", authorName: "carol", postId: "t3_gone"}),
        ];
        vi.mocked(reddit.getModerators).mockReturnValue({
            all: async () => [{username: "a_mod", moderatorInfo: {modPermissions: ["posts"]}}],
        } as never);
        vi.mocked(reddit.getModQueue as unknown as () => unknown).mockImplementation(makeModqueue(() => items) as never);
        vi.mocked(reddit.remove).mockResolvedValue(undefined);
        vi.mocked(reddit.getCurrentSubreddit).mockResolvedValue({
            getCommentsAndPostsByIds: (ids: string[]) => ({
                all: async () => items.filter(({id}) => ids.includes(id)),
            }),
        } as never);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    describe("access", () => {
        const requests: [string, object?][] = [
            ["/api/runs"], ["/api/analytics"], ["/api/scans", {itemType: ["all"]}], ["/api/scans/x/nuke", {}],
        ];

        it.each(requests)("refuses %s without the permission", async (path, body) => {
            vi.mocked(reddit.getModerators).mockReturnValue({all: async () => []} as never);

            expect((await call(path, body)).status).toBe(403);
            expect(fakeRedis.keys()).toEqual([]);
        });

        it("refuses someone who isn't logged in", async () => {
            context.userId = undefined;

            expect((await call("/api/runs")).status).toBe(403);
        });
    });

    describe("scans", () => {
        it("checks every page of the modqueue", async () => {
            await expect(scan()).resolves.toMatchObject({
                checkedCount: 6,
                itemCount: 6,
                finishedAt: START.getTime(),
                matched: {Remove: {postCount: 3, commentCount: 3}},
            });
        });

        it("continues where the last request stopped", async () => {
            const {id} = await startScan();
            const serveModqueue = makeModqueue(() => items);
            // Every page takes longer than a request is allowed to work for.
            vi.mocked(reddit.getModQueue as unknown as () => unknown).mockImplementation(((options: never) => {
                vi.advanceTimersByTime(20_000);
                return serveModqueue(options);
            }) as never);

            const first = (await call<ScanSummary>(`/api/scans/${id}/continue`, {})).body;
            const second = (await call<ScanSummary>(`/api/scans/${id}/continue`, {})).body;

            expect(first).toMatchObject({checkedCount: 4});
            expect(first.finishedAt).toBeUndefined();
            expect(second).toMatchObject({checkedCount: 6, itemCount: 6, finishedAt: expect.any(Number)});
        });

        it("doesn't count a page twice when the request was cut off while storing it", async () => {
            const {id} = await startScan();
            fakeRedis.hSet.mockRejectedValueOnce(new Error("cut off"));

            expect((await call(`/api/scans/${id}/continue`, {})).status).toBe(500);
            expect((await call(`/api/scans/${id}/continue`, {})).body).toMatchObject({checkedCount: 6, itemCount: 6});
        });

        it("ends when Reddit starts the listing over", async () => {
            vi.mocked(reddit.getModQueue as unknown as () => unknown).mockImplementation((({type}: { type: string }) => (
                makeModqueue(() => items)({type})
            )) as never);

            await expect(scan()).resolves.toMatchObject({checkedCount: 4, finishedAt: expect.any(Number)});
        });

        it("doesn't check anything while another request is", async () => {
            const {id} = await startScan();
            await redis.set(`lock:scan:${id}`, "other");

            expect((await call(`/api/scans/${id}/continue`, {})).body).toMatchObject({checkedCount: 0});
            expect(reddit.getModQueue).not.toHaveBeenCalled();
        });

        it("applies the filters and the scan limit for each type", async () => {
            items[0] = makePost({id: "t3_p1", score: 1});

            await expect(scan({itemType: ["post"], checkScore: true, maxScore: 5})).resolves.toMatchObject({
                checkedCount: 3, itemCount: 1,
            });
            await expect(scan({itemType: ["all"], scanLimit: 1})).resolves.toMatchObject({checkedCount: 2});
        });

        it.each([
            {values: {}},
            {values: {itemType: ["all"], useRegex: true, keywords: "("}},
            {values: {itemType: ["all"], reportUseRegex: true, reportKeywords: "("}},
            {values: {itemType: ["all"], ignorePreviouslyApproved: true, reapprovePreviouslyApproved: true}},
        ])("rejects $values", async ({values}) => {
            expect((await call("/api/scans", values)).status).toBe(400);
            expect(fakeRedis.keys()).toEqual([]);
        });

        it("lists the authors and the posts of the comments", async () => {
            const {id} = await scan();

            expect((await call<ScanDetail>(`/api/scans/${id}`)).body).toMatchObject({
                authors: [{name: "bob", count: 4}, {name: "alice", count: 1}, {name: "carol", count: 1}],
                posts: [{id: "t3_p1", title: "First", count: 2}, {id: "t3_gone", count: 1}],
            });
        });

        it("keeps saved scans and deletes the others after a day", async () => {
            const {id} = await scan();
            await scan();
            await call(`/api/scans/${id}/save`, {name: " Spam "});
            vi.setSystemTime(START.getTime() + 25 * 60 * 60 * 1000);

            const {scans} = (await call<Runs>("/api/runs")).body;

            expect(scans).toMatchObject([{id, name: "Spam", saved: true}]);
            expect(fakeRedis.keys().every((key) => key.includes(id))).toBe(true);
        });

        it("doesn't save an unfinished scan", async () => {
            const {id} = await startScan();

            expect((await call(`/api/scans/${id}/save`, {})).status).toBe(404);
        });

        it("deletes everything about a scan", async () => {
            const {id} = await scan();

            expect((await call(`/api/scans/${id}/delete`, {})).status).toBe(200);
            expect(fakeRedis.keys()).toEqual([]);
            expect((await call(`/api/scans/${id}`)).status).toBe(404);
        });

        it("asks to try again while the scan is in use", async () => {
            const {id} = await scan();
            await redis.set(`lock:scan:${id}`, "other");

            expect((await call(`/api/scans/${id}/delete`, {})).status).toBe(409);
        });
    });

    describe("nukes", () => {
        it("nukes a scan and keeps its stats in the history", async () => {
            const {id} = await scan();

            const finished = await nuke(id);

            expect(finished).toMatchObject({
                createdBy: "a_mod", checkedCount: 6, itemCount: 6, handledCount: 6, skippedCount: 0,
                results: {Remove: {postCount: 3, commentCount: 3, failedCount: 0}},
                finishedAt: expect.any(Number),
            });
            expect(reddit.remove).toHaveBeenCalledTimes(6);
            expect((await call<NukeDetail>(`/api/nukes/${finished.id}`)).body).toMatchObject({
                authors: [{name: "bob", count: 4}, {name: "alice", count: 1}, {name: "carol", count: 1}],
                posts: [{id: "t3_p1", title: "First", count: 2}, {id: "t3_gone", count: 1}],
            });
            expect((await call<Runs>("/api/runs")).body).toEqual({scans: [], nukes: [finished], nukeCount: 1});
            expect(fakeRedis.keys()).toEqual([`nuke:${finished.id}`, `nuke:${finished.id}:breakdown`]);
        });

        it("continues where the last request stopped", async () => {
            items = Array.from({length: 120}, (_, index) => makePost({id: `t3_${index}`}));
            vi.mocked(reddit.getModQueue as unknown as () => unknown).mockImplementation(makeModqueue(() => items) as never);
            const {id} = await scan();
            vi.mocked(reddit.remove).mockImplementation(async () => {
                vi.advanceTimersByTime(1000);
            });

            const first = await nuke(id);
            expect(first).toMatchObject({handledCount: 50, results: {Remove: {postCount: 50}}});
            expect(first.finishedAt).toBeUndefined();

            await call(`/api/nukes/${first.id}/continue`, {});
            const last = (await call<NukeSummary>(`/api/nukes/${first.id}/continue`, {})).body;
            expect(last).toMatchObject({handledCount: 120, finishedAt: expect.any(Number)});
            expect(reddit.remove).toHaveBeenCalledTimes(120);
        });

        it("uses a scan for one nuke only", async () => {
            const {id} = await scan();
            const first = (await call<NukeSummary>(`/api/scans/${id}/nuke`, {})).body;
            const second = (await call<NukeSummary>(`/api/scans/${id}/nuke`, {})).body;

            expect(second.id).toBe(first.id);
            expect((await call<Runs>("/api/runs")).body).toMatchObject({scans: [], nukeCount: 1});
            expect((await call(`/api/scans/${id}/delete`, {})).status).toBe(404);
        });

        it("leaves items alone that were approved after the scan", async () => {
            const {id} = await scan();
            items[3] = makeComment({id: "t1_c1", postId: "t3_p1", approvedAtUtc: 1_800_000_000});

            await expect(nuke(id)).resolves.toMatchObject({
                skippedCount: 1, handledCount: 6, results: {Remove: {commentCount: 2}},
            });
            expect(reddit.remove).not.toHaveBeenCalledWith("t1_c1", false);
        });

        it("leaves what failed out of the stats", async () => {
            vi.mocked(reddit.remove).mockImplementation(async (itemId) => {
                if (itemId === "t3_p1") {
                    throw new Error("nope");
                }
            });
            const {id} = await scan();

            const finished = await nuke(id);

            expect(finished.results.Remove).toEqual({postCount: 2, commentCount: 3, failedCount: 1});
            const {authors} = (await call<NukeDetail>(`/api/nukes/${finished.id}`)).body;
            expect(authors.map(({name}) => name)).not.toContain("alice");
        });

        it.each([{when: "unfinished", run: startScan}, {when: "empty", run: () => {
            items = [];
            return scan();
        }}])("doesn't nuke an $when scan", async ({run}) => {
            const {id} = await run();

            expect((await call(`/api/scans/${id}/nuke`, {})).status).toBe(404);
        });
    });

    it("adds up the nukes of the period, including ones from the form", async () => {
        const matches = {t1_c1: {actions: ["Remove" as const], author: "bob", approvedAt: 0, postId: "t3_p1" as const}};
        const outcomes = {t1_c1: {done: ["Remove" as const], failed: []}};
        await recordFormNuke({checkedCount: 1, matches, values: {}}, outcomes, START.getTime() - 40 * 86_400_000);
        await recordFormNuke({checkedCount: 1, matches, values: {}}, outcomes, START.getTime() - 86_400_000);
        await nuke((await scan()).id);

        const recent = (await call<Analytics>("/api/analytics?days=30")).body;
        const all = (await call<Analytics>("/api/analytics?days=0")).body;

        expect(recent.nukes).toHaveLength(2);
        expect(recent.authors[0]).toEqual({name: "bob", count: 5});
        expect(recent.posts[0]).toEqual({id: "t3_p1", title: "First", count: 3});
        expect(all.nukes).toHaveLength(3);
        expect(all.authors[0]).toEqual({name: "bob", count: 6});
    });
});

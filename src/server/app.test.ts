import { createDevvitTest } from "@devvit/test/server/vitest";
import { type Comment, type Post, reddit, redis } from "@devvit/web/server";
import type { UiResponse } from "@devvit/web/shared";
import { readFileSync } from "node:fs";
import { afterEach, expect, vi } from "vitest";
import { app } from "./app";
import type { ControlPanelValues } from "./forms";

const test = createDevvitTest({ settings: { retryLimit: 2 } });
const HOUR = 60 * 60 * 1000;

afterEach(() => {
    vi.restoreAllMocks();
});

type ItemOverrides = Partial<Record<Exclude<keyof Post | keyof Comment, "id">, unknown>> & { approved?: boolean };

function makeItem(id: string, overrides: ItemOverrides = {}) {
    return {
        id,
        authorName: "spammer",
        body: "body",
        createdAt: new Date(Date.now() - HOUR),
        distinguishedBy: undefined,
        isApproved: () => overrides.approved ?? false,
        isStickied: () => overrides.stickied ?? false,
        modReportReasons: [],
        numReports: 0,
        numberOfReports: 0,
        removed: false,
        score: 1,
        spam: false,
        title: "title",
        userReportReasons: [],
        ...overrides,
    };
}

function mockModqueue(items: ReturnType<typeof makeItem>[], permissions = ["posts"]) {
    const getModQueue = vi.fn(({ type, limit }: { type: string; limit?: number }) => ({
        all: async () => items
            .filter(({ id }) => id.startsWith(type === "post" ? "t3_" : "t1_"))
            .slice(0, limit),
    }));
    vi.spyOn(reddit, "getCurrentSubreddit").mockResolvedValue({
        name: "testsub",
        getModQueue,
        getModerators: () => ({ all: async () => [{ username: "a_mod" }] }),
    } as never);
    vi.spyOn(reddit, "getUserById").mockResolvedValue({
        getModPermissionsForSubreddit: async () => permissions,
    } as never);
    return getModQueue;
}

async function post(path: string, body: unknown = {}): Promise<UiResponse> {
    const response = await app.request(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
    return await response.json() as UiResponse;
}

const scan = (values: ControlPanelValues = {}) =>
    post("/internal/form/scan-modqueue", { itemType: ["all"], ...values });
const nuke = () => post("/internal/form/nuke-items");
const toastText = ({ showToast }: UiResponse) => typeof showToast === "string" ? showToast : showToast?.text;

test("devvit.json endpoints and forms are all handled", async () => {
    const config = JSON.parse(readFileSync("devvit.json", "utf8"));
    const routes = app.routes.map(({ path }) => path);
    const endpoints = [
        ...config.menu.items.map(({ endpoint }: { endpoint: string }) => endpoint),
        ...Object.values(config.forms),
    ];
    expect(routes).toEqual(expect.arrayContaining(endpoints));

    const { showForm } = await post("/internal/menu/nuke-modqueue");
    expect(showForm?.name).toBe("controlPanel");
    expect(config.forms).toHaveProperty(showForm!.name);
});

test("scan requires the posts permission", async () => {
    const getModQueue = mockModqueue([makeItem("t3_a")], ["wiki"]);
    const response = await scan();
    expect(toastText(response)).toContain("necessary permissions");
    expect(response.showForm).toBeUndefined();
    expect(getModQueue).not.toHaveBeenCalled();
});

test("scan stores the matches and asks for confirmation", async ({ userId }) => {
    mockModqueue([makeItem("t3_a"), makeItem("t1_b"), makeItem("t1_c")]);
    const response = await scan();
    expect(response.showForm?.name).toBe("confirmNuke");
    expect(response.showForm?.form.description).toBe(
        "Found 3 items to remove (Posts: 1, Comments: 2). Are you sure you want to nuke these items?",
    );
    expect(await redis.get(`${userId}_itemsToRemove`)).toBe("t1_b,t1_c,t3_a");
});

test("scan only fetches the selected type, up to the limit", async ({ userId }) => {
    const getModQueue = mockModqueue([makeItem("t3_a"), makeItem("t3_b"), makeItem("t1_c")]);
    await scan({ itemType: ["post"], scanLimit: 1 });
    expect(getModQueue.mock.calls).toEqual([[{ type: "post", limit: 1 }]]);
    expect(await redis.get(`${userId}_itemsToRemove`)).toBe("t3_a");
});

test.each<[string, ControlPanelValues, ItemOverrides, ItemOverrides]>([
    ["score", { checkScore: true, maxScore: 5 }, { score: 5 }, { score: 6 }],
    ["age", { checkAge: true, minAge: 2 }, { createdAt: new Date(Date.now() - 3 * HOUR) }, {}],
    ["reports", { checkReports: true, minReports: 2 }, { numberOfReports: 2 }, { numberOfReports: 1 }],
    ["sticky", { ignoreSticky: true }, {}, { stickied: true }],
    ["keywords", { keywords: "foo\nBAR" }, { title: "a bar" }, { title: "baz" }],
    ["regex", { keywords: "no\\s+u", useRegex: true }, { body: "No  U" }, { body: "nou" }],
    ["user reports", { reportKeywords: "spam" }, { userReportReasons: ["Spam"] }, {}],
    [
        "mod reports only",
        { reportKeywords: "spam", ignoreUserReports: true },
        { modReportReasons: ["spam"] },
        { userReportReasons: ["spam"] },
    ],
    ["moderator", { ignoreModerator: true }, {}, { authorName: "a_mod" }],
    ["distinguished", { ignoreModerator: true }, {}, { distinguishedBy: "moderator" }],
    ["visible", { ignoreVisible: true }, { removedByCategory: "automod_filtered" }, {}],
])("%s filter", async (_name, values, match, skipped) => {
    mockModqueue([makeItem("t3_match", match), makeItem("t3_skip", skipped)]);
    const { showForm } = await scan(values);
    expect(showForm?.form.description).toContain("Found 1 item to remove (Posts: 1)");
    expect(await redis.get("t2_testuser_itemsToRemove")).toBe("t3_match");
});

test("a filter without a value matches nothing", async () => {
    mockModqueue([makeItem("t3_a", { score: -5 })]);
    for (const values of [{ checkScore: true }, { checkAge: true }, { checkReports: true }]) {
        expect(toastText(await scan(values))).toContain("No items found to nuke");
    }
    expect(toastText(await scan({ checkAge: true, minAge: null } as never))).toContain("No items found to nuke");
});

test("an invalid regex shows an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockModqueue([makeItem("t3_a")]);
    expect(toastText(await scan({ keywords: "(", useRegex: true }))).toContain("An error occurred");
});

test("nuke acts on the scanned items and reports every outcome", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockModqueue([
        makeItem("t3_a"),
        makeItem("t1_flaky"),
        makeItem("t1_broken"),
        makeItem("t3_ok", { approved: true }),
    ]);
    const { showForm } = await scan({ reapprovePreviouslyApproved: true, ignoreReportsPreviouslyApproved: true });
    expect(showForm?.form.description).toBe(
        "Found 3 items to remove (Posts: 1, Comments: 2), 1 item to re-approve (Posts: 1), "
        + "and 1 item to ignore reports on (Posts: 1). Are you sure you want to nuke these items?",
    );

    let flakyFailed = false;
    const remove = vi.spyOn(reddit, "remove").mockImplementation(async (id) => {
        if (id === "t1_broken" || (id === "t1_flaky" && !flakyFailed)) {
            flakyFailed ||= id === "t1_flaky";
            throw new Error("nope");
        }
    });
    const approve = vi.spyOn(reddit, "approve").mockResolvedValue();
    const ignoreReports = vi.fn();
    vi.spyOn(reddit, "getPostById").mockResolvedValue({ ignoreReports } as never);

    expect(toastText(await nuke())).toBe(
        "Successfully removed 2 items (Post: 1, Comment: 1). Successfully re-approved 1 item (Post: 1). "
        + "Successfully ignored reports on 1 item (Post: 1). Failed to remove 1 items",
    );
    expect(remove).toHaveBeenCalledWith("t3_a", false);
    expect(remove.mock.calls.filter(([id]) => id === "t1_broken")).toHaveLength(2);
    expect(approve.mock.calls).toEqual([["t3_ok"]]);
    expect(ignoreReports).toHaveBeenCalledOnce();
});

test("unexpected errors are shown as a toast", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(redis, "get").mockRejectedValue(new Error("redis is down"));
    expect(toastText(await nuke())).toContain("Something went wrong");
});

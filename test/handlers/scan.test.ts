import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

const {context} = vi.hoisted(() => ({
    context: {subredditName: "test", userId: "t2_mod" as string | undefined},
}));
vi.mock("@devvit/web/server", () => ({context}));
vi.mock("../../src/server/services/modqueue.js", () => ({scanModqueue: vi.fn()}));
vi.mock("../../src/server/services/permissions.js", () => ({canNuke: vi.fn()}));
vi.mock("../../src/server/services/storedMatches.js", () => ({storeScan: vi.fn()}));

import {handleScanForm} from "../../src/server/handlers/scan.js";
import {scanModqueue} from "../../src/server/services/modqueue.js";
import {canNuke} from "../../src/server/services/permissions.js";
import {storeScan} from "../../src/server/services/storedMatches.js";
import type {ControlPanelValues} from "../../src/server/types.js";
import {makeComment, makePost} from "../helpers/items.js";

const values: ControlPanelValues = {itemType: ["all"]};

const foundItem = {
    checkedCount: 1,
    stoppedEarly: false,
    matches: {Remove: [makePost()], Approve: [], IgnoreReports: []},
};

function toast(text: string) {
    return {showToast: {text, appearance: "neutral"}};
}

const notPermitted = toast(
    "You do not have the necessary permissions to nuke the modqueue! You must have at least 'posts' permissions.",
);

describe("scan form", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        context.userId = "t2_mod";
        vi.mocked(canNuke).mockResolvedValue(true);
        vi.mocked(scanModqueue).mockResolvedValue({
            checkedCount: 5,
            stoppedEarly: false,
            matches: {Remove: [], Approve: [], IgnoreReports: []},
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("does not scan without a user", async () => {
        context.userId = undefined;

        await expect(handleScanForm(values)).resolves.toEqual(notPermitted);
        expect(scanModqueue).not.toHaveBeenCalled();
    });

    it("does not scan when approved items are to be both ignored and re-approved", async () => {
        const both = {...values, ignorePreviouslyApproved: true, reapprovePreviouslyApproved: true};

        await expect(handleScanForm(both)).resolves.toEqual(toast(
            "Choose either 'Ignore Previously Approved Items' or 'Re-Approve Previously Approved Items', not both.",
        ));
        expect(scanModqueue).not.toHaveBeenCalled();
    });

    it.each([
        {scan: "is still running", mockScan: () => new Promise<never>(() => {})},
        {scan: "found items", mockScan: async () => foundItem},
        {scan: "failed", mockScan: () => Promise.reject(new Error("unavailable"))},
    ])("stops without permission when the scan $scan", async ({mockScan}) => {
        vi.mocked(canNuke).mockResolvedValue(false);
        vi.mocked(scanModqueue).mockImplementation(mockScan);

        await expect(handleScanForm(values)).resolves.toEqual(notPermitted);
        expect(storeScan).not.toHaveBeenCalled();
        expect(vi.mocked(scanModqueue).mock.calls[0]?.[3].aborted).toBe(true);
    });

    it("waits for the permission check before showing results", async () => {
        const permission = Promise.withResolvers<boolean>();
        vi.mocked(canNuke).mockReturnValue(permission.promise);
        vi.mocked(scanModqueue).mockResolvedValue(foundItem);

        const response = handleScanForm(values);
        await vi.waitFor(() => expect(scanModqueue).toHaveBeenCalled());
        await new Promise((resolve) => setImmediate(resolve));
        expect(storeScan).not.toHaveBeenCalled();

        permission.resolve(true);
        expect(await response).toHaveProperty("showForm.name", "confirmNuke");
    });

    it("reports what was checked when time runs out", async () => {
        vi.useFakeTimers();
        vi.mocked(scanModqueue).mockImplementation((_subreddit, _itemType, _values, signal) => (
            new Promise((resolve) => {
                signal.addEventListener("abort", () => resolve({...foundItem, stoppedEarly: true}));
            })
        ));

        const response = handleScanForm(values);
        await vi.advanceTimersByTimeAsync(24_999);
        expect(storeScan).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);

        expect(await response).toMatchObject({
            showToast: "Checked 1 items in the modqueue before running out of time",
            showForm: {name: "confirmNuke"},
        });
    });

    it("checks permissions in the current subreddit", async () => {
        await handleScanForm(values);

        expect(canNuke).toHaveBeenCalledExactlyOnceWith("t2_mod", "test");
    });

    it.each([{}, {itemType: []}])("requires an item type: %j", async (missing) => {
        await expect(handleScanForm(missing)).resolves.toEqual(toast("You must select a type of item to nuke"));
        expect(scanModqueue).not.toHaveBeenCalled();
    });

    it("does not ask for confirmation when nothing matches", async () => {
        await expect(handleScanForm(values)).resolves.toEqual(
            toast("Checked 5 items in the modqueue. No items found to nuke"),
        );
        expect(storeScan).not.toHaveBeenCalled();
    });

    it("stores the matches and asks for confirmation", async () => {
        const matches = {Remove: [makePost(), makeComment()], Approve: [], IgnoreReports: []};
        vi.mocked(scanModqueue).mockResolvedValue({checkedCount: 5, stoppedEarly: false, matches});

        const response = await handleScanForm(values);

        expect(scanModqueue).toHaveBeenCalledExactlyOnceWith("test", "all", values, expect.any(AbortSignal));
        expect(storeScan).toHaveBeenCalledExactlyOnceWith("t2_mod", {
            checkedCount: 5,
            values,
            matches: {
                t3_post1: {actions: ["Remove"], author: "alice", approvedAt: 0},
                t1_comment1: {actions: ["Remove"], author: "alice", approvedAt: 0, postId: "t3_post1"},
            },
        });
        expect(response).toEqual({
            showToast: "Checked 5 items in the modqueue",
            showForm: {
                name: "confirmNuke",
                form: {
                    fields: [],
                    title: "Confirm Nuke",
                    acceptLabel: "Nuke!",
                    description: "Found 2 items to remove (Posts: 1, Comments: 1). "
                        + "Are you sure you want to nuke these items?",
                },
            },
        });
    });

    it.each(["Approve", "IgnoreReports"] as const)("asks for confirmation when items only match %s", async (action) => {
        vi.mocked(scanModqueue).mockResolvedValue({
            checkedCount: 1,
            stoppedEarly: false,
            matches: {Remove: [], Approve: [], IgnoreReports: [], [action]: [makePost()]},
        });

        expect(await handleScanForm(values)).toHaveProperty("showForm.name", "confirmNuke");
    });

    it.each([
        {step: "scanning", mock: scanModqueue},
        {step: "storing the matches", mock: storeScan},
    ])("shows an error when $step fails", async ({mock}) => {
        vi.mocked(scanModqueue).mockResolvedValue(foundItem);
        vi.mocked(mock as typeof storeScan).mockRejectedValue(new Error("unavailable"));

        await expect(handleScanForm(values)).resolves.toEqual(toast("An error occurred scanning the modqueue"));
    });
});

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

const {context} = vi.hoisted(() => ({context: {userId: "t2_mod" as string | undefined}}));
vi.mock("@devvit/web/server", () => ({context}));
vi.mock("../../src/server/services/nuke.js", async (importOriginal) => ({
    ...await importOriginal<typeof import("../../src/server/services/nuke.js")>(),
    nukeItems: vi.fn(),
}));
vi.mock("../../src/server/services/nukes.js", () => ({recordFormNuke: vi.fn()}));
vi.mock("../../src/server/services/storedMatches.js", () => ({takeStoredScan: vi.fn()}));

import {handleNukeForm} from "../../src/server/handlers/nuke.js";
import {nukeItems} from "../../src/server/services/nuke.js";
import {recordFormNuke} from "../../src/server/services/nukes.js";
import {takeStoredScan} from "../../src/server/services/storedMatches.js";
import type {StoredScan} from "../../src/server/services/storedMatches.js";
import type {Outcomes} from "../../src/server/types.js";

const scan: StoredScan = {
    checkedCount: 5,
    values: {itemType: ["all"]},
    matches: {
        t3_a: {actions: ["Remove"], author: "alice", approvedAt: 0},
        t1_b: {actions: ["Remove"], author: "bob", approvedAt: 0, postId: "t3_a"},
    },
};
const outcomes: Outcomes = {t3_a: {done: ["Remove"], failed: []}, t1_b: {done: [], failed: ["Remove"]}};
const resultToast = {
    showToast: {
        text: "Successfully removed 1 item (Post: 1). Failed to remove 1 items",
        appearance: "neutral",
    },
};

describe("nuke form", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        context.userId = "t2_mod";
    });

    afterEach(() => vi.restoreAllMocks());

    it("nukes the moderator's last scan, adds it to the history, and reports the outcome", async () => {
        vi.mocked(takeStoredScan).mockResolvedValue(scan);
        vi.mocked(nukeItems).mockResolvedValue(outcomes);

        await expect(handleNukeForm()).resolves.toEqual(resultToast);
        expect(takeStoredScan).toHaveBeenCalledExactlyOnceWith("t2_mod");
        expect(nukeItems).toHaveBeenCalledExactlyOnceWith(scan.matches);
        expect(recordFormNuke).toHaveBeenCalledExactlyOnceWith(scan, outcomes, expect.any(Number));
    });

    it("still reports the outcome when the history can't be written", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(takeStoredScan).mockResolvedValue(scan);
        vi.mocked(nukeItems).mockResolvedValue(outcomes);
        vi.mocked(recordFormNuke).mockRejectedValue(new Error("redis is down"));

        await expect(handleNukeForm()).resolves.toEqual(resultToast);
    });

    it("doesn't nuke the same scan twice", async () => {
        vi.mocked(takeStoredScan).mockResolvedValue(undefined);

        expect(await handleNukeForm()).toHaveProperty("showToast.text", expect.stringContaining("already nuked"));
        expect(nukeItems).not.toHaveBeenCalled();
    });

    it("rejects without a user", async () => {
        context.userId = undefined;

        await expect(handleNukeForm()).rejects.toThrow("userId is required");
        expect(nukeItems).not.toHaveBeenCalled();
    });
});

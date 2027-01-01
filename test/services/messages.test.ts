import {describe, expect, it} from "vitest";

import {buildConfirmMessage, buildResultMessage} from "../../src/server/services/messages.js";
import {makeComment, makePost} from "../helpers/items.js";

const none = {postCount: 0, commentCount: 0, failedCount: 0};

describe("confirmation message", () => {
    it("describes a single item", () => {
        expect(buildConfirmMessage({Remove: [makePost()], Approve: [], IgnoreReports: []})).toBe(
            "Found 1 item to remove (Posts: 1). Are you sure you want to nuke these items?",
        );
    });

    it("joins two actions", () => {
        expect(buildConfirmMessage({Remove: [makeComment()], Approve: [makePost()], IgnoreReports: []})).toBe(
            "Found 1 item to remove (Comments: 1) and 1 item to re-approve (Posts: 1). "
            + "Are you sure you want to nuke these items?",
        );
    });

    it("joins every action", () => {
        expect(buildConfirmMessage({
            Remove: [makePost(), makeComment(), makeComment()],
            Approve: [makePost()],
            IgnoreReports: [makePost()],
        })).toBe(
            "Found 3 items to remove (Posts: 1, Comments: 2), 1 item to re-approve (Posts: 1), "
            + "and 1 item to ignore reports on (Posts: 1). Are you sure you want to nuke these items?",
        );
    });
});

describe("result message", () => {
    it("reports when nothing was nuked", () => {
        expect(buildResultMessage({Remove: none, Approve: none, IgnoreReports: none})).toBe("No items were nuked");
    });

    it("reports every outcome in one message", () => {
        expect(buildResultMessage({
            Remove: {postCount: 1, commentCount: 1, failedCount: 1},
            Approve: {postCount: 2, commentCount: 0, failedCount: 0},
            IgnoreReports: {postCount: 1, commentCount: 0, failedCount: 0},
        })).toBe(
            "Successfully removed 2 items (Post: 1, Comment: 1). Successfully re-approved 2 items (Posts: 2). "
            + "Successfully ignored reports on 1 item (Post: 1). Failed to remove 1 items",
        );
    });

    it("lists every failure", () => {
        const failed = {postCount: 0, commentCount: 0, failedCount: 2};

        expect(buildResultMessage({Remove: failed, Approve: failed, IgnoreReports: failed})).toBe(
            "Failed to remove 2 items, re-approve 2 items, and ignore reports on 2 items",
        );
    });
});

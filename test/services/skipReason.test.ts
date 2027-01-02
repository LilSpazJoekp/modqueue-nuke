import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {getSkipReason} from "../../src/server/services/skipReason.js";
import type {ControlPanelValues} from "../../src/server/types.js";
import {makeComment, makePost} from "../helpers/items.js";

type Overrides = Record<string, unknown>;

const twoHoursAgo = new Date("2026-09-17T10:00:00Z");
const oneHourAgo = new Date("2026-09-17T11:00:00Z");

describe("skip reasons", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-09-17T12:00:00Z"));
    });

    afterEach(() => vi.useRealTimers());

    it("matches everything without filters", () => {
        expect(getSkipReason(makePost(), {}, [])).toBeUndefined();
        expect(getSkipReason(makeComment(), {}, [])).toBeUndefined();
    });

    it.each<[string, ControlPanelValues, Overrides, Overrides, string]>([
        ["score", {checkScore: true, maxScore: 5}, {score: 5}, {score: 6}, "the score is too high (Score: 6)"],
        [
            "age", {checkAge: true, minAge: 2}, {createdAt: twoHoursAgo}, {createdAt: oneHourAgo},
            "it isn't old enough (Age: 1 hour ago)",
        ],
        [
            "report count", {checkReports: true, minReports: 2}, {numberOfReports: 2}, {numberOfReports: 1},
            "report count is too low (Reports: 1)",
        ],
        ["sticky", {ignoreSticky: true}, {}, {isStickied: () => true}, "it is stickied"],
        [
            "author", {authors: "someone\nu/Spammer"}, {authorName: "spammer"}, {authorName: "spammer2"},
            "the author isn't one of the specified authors",
        ],
        [
            "title keyword", {keywords: "foo\nBAR"}, {title: "a bar"}, {title: "baz"},
            "the title/body doesn't contain the specified keywords",
        ],
        [
            "body regex", {keywords: "no\\s+u", useRegex: true}, {body: "No  U"}, {body: "nou"},
            "the title/body doesn't contain the specified keywords",
        ],
        [
            "missing body", {keywords: "post"}, {body: undefined}, {body: undefined, title: "other"},
            "the title/body doesn't contain the specified keywords",
        ],
        [
            "report reason", {reportKeywords: "spam"}, {userReportReasons: ["Spam"]}, {},
            "its reports doesn't contain the specified keywords",
        ],
        [
            "mod report reason", {reportKeywords: "spam", ignoreUserReports: true},
            {modReportReasons: ["spam"]}, {userReportReasons: ["spam"]},
            "its reports doesn't contain the specified keywords",
        ],
        [
            "report reason regex", {reportKeywords: "^spam$", reportUseRegex: true},
            {userReportReasons: ["spam"]}, {userReportReasons: ["spammy"]},
            "its reports doesn't contain the specified keywords",
        ],
        [
            "moderator", {ignoreModerator: true}, {}, {authorName: "a_mod"},
            "the author is a moderator or distinguished",
        ],
        [
            "distinguished", {ignoreModerator: true}, {}, {distinguishedBy: "admin"},
            "the author is a moderator or distinguished",
        ],
        ["visible", {ignoreVisible: true}, {removed: true}, {}, "it is visible"],
    ])("filters by %s", (_name, values, match, skipped, reason) => {
        expect(getSkipReason(makePost(match), values, ["a_mod"])).toBeUndefined();
        expect(getSkipReason(makePost(skipped), values, ["a_mod"])).toBe(reason);
    });

    it("searches the body and reports of comments", () => {
        const comment = makeComment({body: "buy now", numReports: 3});

        expect(getSkipReason(comment, {keywords: "buy", checkReports: true, minReports: 3}, [])).toBeUndefined();
        expect(getSkipReason(comment, {checkReports: true, minReports: 4}, [])).toBe(
            "report count is too low (Reports: 3)",
        );
    });

    it("ignores a blank author filter", () => {
        expect(getSkipReason(makePost(), {authors: ""}, [])).toBeUndefined();
    });

    it("requires every filter to match", () => {
        const values = {checkScore: true, maxScore: 5, keywords: "spam"};

        expect(getSkipReason(makePost({score: 1, body: "spam"}), values, [])).toBeUndefined();
        expect(getSkipReason(makePost({score: 1}), values, [])).toBeDefined();
        expect(getSkipReason(makePost({score: 9, body: "spam"}), values, [])).toBeDefined();
    });

    it.each([
        {checkScore: true},
        {checkAge: true},
        {checkReports: true},
        {checkAge: true, minAge: null},
        {authors: "\n"},
    ])("matches nothing when an enabled filter has no value: %j", (values) => {
        const item = makePost({score: -5, numberOfReports: 9, createdAt: twoHoursAgo});

        expect(getSkipReason(item, values as ControlPanelValues, [])).toBeDefined();
    });

    it("throws for an invalid regular expression", () => {
        expect(() => getSkipReason(makePost(), {keywords: "(", useRegex: true}, [])).toThrow(SyntaxError);
    });
});

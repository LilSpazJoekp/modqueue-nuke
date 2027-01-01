import {describe, expect, it} from "vitest";

import {getReportCount, isPostItem, isVisible} from "../../src/server/utils/items.js";
import {makeComment, makePost} from "../helpers/items.js";

describe("item utilities", () => {
    it("distinguishes posts from comments", () => {
        expect(isPostItem(makePost())).toBe(true);
        expect(isPostItem(makeComment())).toBe(false);
    });

    it("reads the report count of posts and comments", () => {
        expect(getReportCount(makePost({numberOfReports: 2}))).toBe(2);
        expect(getReportCount(makeComment({numReports: 3}))).toBe(3);
    });

    it.each([
        {overrides: {}, visible: true},
        {overrides: {spam: true}, visible: false},
        {overrides: {removed: true}, visible: false},
        {overrides: {removedByCategory: "automod_filtered"}, visible: false},
        {overrides: {removedByCategory: "moderator"}, visible: true},
    ])("considers a post with $overrides visible: $visible", ({overrides, visible}) => {
        expect(isVisible(makePost(overrides))).toBe(visible);
    });

    it("considers comments visible unless removed or spam", () => {
        expect(isVisible(makeComment())).toBe(true);
        expect(isVisible(makeComment({removed: true}))).toBe(false);
        expect(isVisible(makeComment({spam: true}))).toBe(false);
    });
});

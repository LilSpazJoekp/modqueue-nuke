import {describe, expect, it} from "vitest";

import {matchesKeywords} from "../../src/server/utils/keywords.js";

describe("keyword matching", () => {
    it("matches any line, ignoring case", () => {
        expect(matchesKeywords("foo\nBuy Now", "please buy now!")).toBe(true);
        expect(matchesKeywords("foo\nbar", "baz")).toBe(false);
    });

    it("treats keywords literally unless using a regular expression", () => {
        expect(matchesKeywords("a.c", "abc")).toBe(false);
        expect(matchesKeywords("a.c", "ABC", true)).toBe(true);
    });

    it("throws for an invalid regular expression", () => {
        expect(() => matchesKeywords("(", "text", true)).toThrow(SyntaxError);
    });
});

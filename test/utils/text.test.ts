import {describe, expect, it} from "vitest";

import {formatDetails, humanList} from "../../src/server/utils/text.js";

describe("text utilities", () => {
    it.each([
        [[], ""],
        [["a"], "a"],
        [["a", "b"], "a and b"],
        [["a", "b", "c"], "a, b, and c"],
    ])("lists %j", (items, expected) => {
        expect(humanList(items)).toBe(expected);
    });

    it("formats details, leaving out empty ones", () => {
        expect(formatDetails(
            {name: "Posts", count: 2},
            {name: "Comments", count: 0},
            {name: "Age", value: "1 hour ago"},
            {name: "Flair", value: ""},
        )).toBe("(Posts: 2, Age: 1 hour ago)");
        expect(formatDetails({name: "Posts", count: 0})).toBe("");
    });
});

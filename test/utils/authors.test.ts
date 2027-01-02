import {describe, expect, it} from "vitest";

import {matchesAuthors} from "../../src/server/utils/authors.js";

describe("author matching", () => {
    it.each(["spammer", "SPAMMER", "u/Spammer", "/u/spammer", "U/spammer", "  spammer  ", "other\r\nspammer\r\n"])(
        "matches Spammer with %j",
        (authors) => {
            expect(matchesAuthors(authors, "Spammer")).toBe(true);
        },
    );

    it.each(["spam", "spammer2", "other\nu/another", "\n", "  ", "u/"])("does not match Spammer with %j", (authors) => {
        expect(matchesAuthors(authors, "Spammer")).toBe(false);
    });
});

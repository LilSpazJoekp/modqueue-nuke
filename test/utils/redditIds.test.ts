import {describe, expect, it} from "vitest";

import {isPostId, toUserId} from "../../src/server/utils/redditIds.js";

describe("Reddit ID utilities", () => {
    it("recognizes post IDs", () => {
        expect(isPostId("t3_abc")).toBe(true);
        expect(isPostId("t1_abc")).toBe(false);
    });

    it("prefixes user IDs once", () => {
        expect(toUserId("abc")).toBe("t2_abc");
        expect(toUserId("t2_abc")).toBe("t2_abc");
    });
});

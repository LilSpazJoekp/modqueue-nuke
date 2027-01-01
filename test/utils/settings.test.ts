import {beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", () => ({settings: {get: vi.fn()}}));

import {settings} from "@devvit/web/server";
import {getNumberSetting} from "../../src/server/utils/settings.js";

describe("settings", () => {
    beforeEach(() => vi.resetAllMocks());

    it.each([
        [5, 5],
        ["5", 5],
        [[5], 5],
        ["five", 3],
        [undefined, 3],
    ])("reads %j as the number %d", async (value, expected) => {
        vi.mocked(settings.get).mockResolvedValue(value as never);

        await expect(getNumberSetting("retryLimit", 3)).resolves.toBe(expected);
        expect(settings.get).toHaveBeenCalledExactlyOnceWith("retryLimit");
    });
});

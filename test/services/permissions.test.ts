import {beforeEach, describe, expect, it, vi} from "vitest";

const {context} = vi.hoisted(() => ({context: {username: "a_mod" as string | undefined}}));
vi.mock("@devvit/web/server", () => ({context, reddit: {getModerators: vi.fn(), getUserById: vi.fn()}}));

import {reddit} from "@devvit/web/server";
import {canNuke} from "../../src/server/services/permissions.js";

function mockModerators(...moderators: { username: string; permissions: string[] }[]) {
    vi.mocked(reddit.getModerators).mockReturnValue({
        all: async () => moderators.map(({username, permissions}) => ({
            username,
            moderatorInfo: {modPermissions: permissions},
        })),
    } as never);
}

describe("permissions", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        context.username = "a_mod";
        mockModerators({username: "a_mod", permissions: ["all"]});
    });

    it.each([
        {permissions: ["all"], allowed: true},
        {permissions: ["wiki", "posts"], allowed: true},
        {permissions: ["wiki", "mail"], allowed: false},
        {permissions: [], allowed: false},
    ])("allows $permissions: $allowed", async ({permissions, allowed}) => {
        mockModerators({username: "A_Mod", permissions});

        await expect(canNuke("t2_mod", "test")).resolves.toBe(allowed);
        expect(reddit.getModerators).toHaveBeenCalledExactlyOnceWith({subredditName: "test", username: "a_mod"});
        expect(reddit.getUserById).not.toHaveBeenCalled();
    });

    it("denies a user that isn't a moderator", async () => {
        mockModerators();

        await expect(canNuke("t2_mod", "test")).resolves.toBe(false);
    });

    it("ignores the permissions of other moderators", async () => {
        mockModerators({username: "someone_else", permissions: ["all"]});

        await expect(canNuke("t2_mod", "test")).resolves.toBe(false);
    });

    it("looks up the username when the request doesn't have it", async () => {
        context.username = undefined;
        vi.mocked(reddit.getUserById).mockResolvedValue({username: "a_mod"} as never);

        await expect(canNuke("t2_mod", "test")).resolves.toBe(true);
        expect(reddit.getUserById).toHaveBeenCalledExactlyOnceWith("t2_mod");
    });

    it("denies a user that can't be found", async () => {
        context.username = undefined;
        vi.mocked(reddit.getUserById).mockResolvedValue(undefined);

        await expect(canNuke("t2_mod", "test")).resolves.toBe(false);
        expect(reddit.getModerators).not.toHaveBeenCalled();
    });
});

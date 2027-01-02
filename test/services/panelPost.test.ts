import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", async () => ({
    context: {subredditName: "test"},
    redis: (await import("../helpers/redis.js")).makeRedis(),
    reddit: {getCurrentSubreddit: vi.fn(), remove: vi.fn(), submitCustomPost: vi.fn()},
}));

import {reddit, redis} from "@devvit/web/server";
import {createApp} from "../../src/server/app.js";
import {makePost} from "../helpers/items.js";
import type {makeRedis} from "../helpers/redis.js";

const deletePost = vi.fn();
let panelPosts: ReturnType<typeof makePost>[];

async function post(path: string) {
    return (await createApp().request(path, {method: "POST"})).json();
}

const openPanel = () => post("/internal/menu/open-panel");
const navigateToPanel = {navigateTo: "https://www.reddit.com/r/test/comments/panel1/"};

describe("panel post", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        (redis as unknown as ReturnType<typeof makeRedis>).clear();
        panelPosts = [];
        vi.mocked(reddit.submitCustomPost).mockImplementation(async () => {
            const id = `panel${panelPosts.length + 1}`;
            const created = makePost({id: `t3_${id}`, permalink: `/r/test/comments/${id}/`, delete: deletePost});
            panelPosts.push(created);
            return created;
        });
        vi.mocked(reddit.remove).mockImplementation(async (id) => {
            Object.assign(panelPosts.find((panelPost) => panelPost.id === id)!, {removed: true});
        });
        vi.mocked(reddit.getCurrentSubreddit).mockResolvedValue({
            getCommentsAndPostsByIds: (ids: string[]) => ({
                all: async () => panelPosts.filter(({id}) => ids.includes(id)),
            }),
        } as never);
    });

    afterEach(() => vi.restoreAllMocks());

    it("is created and removed on install, and reused after that", async () => {
        await post("/internal/triggers/app-install");
        await post("/internal/triggers/app-install");
        await post("/internal/triggers/app-upgrade");

        expect(reddit.submitCustomPost).toHaveBeenCalledOnce();
        expect(vi.mocked(reddit.remove).mock.calls).toEqual([["t3_panel1", false]]);
        await expect(openPanel()).resolves.toEqual(navigateToPanel);
    });

    it("is created when the menu is used without one", async () => {
        await expect(openPanel()).resolves.toEqual(navigateToPanel);
        expect(panelPosts[0]).toHaveProperty("removed", true);
    });

    it("is removed again if someone approved it", async () => {
        await openPanel();
        Object.assign(panelPosts[0]!, {removed: false});

        await openPanel();

        expect(panelPosts[0]).toHaveProperty("removed", true);
    });

    it("is replaced if it was deleted", async () => {
        await openPanel();
        Object.assign(panelPosts[0]!, {removedByCategory: "deleted"});

        await openPanel();

        expect(reddit.submitCustomPost).toHaveBeenCalledTimes(2);
    });

    it("is deleted when it can't be removed", async () => {
        vi.mocked(reddit.remove).mockRejectedValue(new Error("unavailable"));

        await expect(openPanel()).resolves.toHaveProperty("showToast.text", "Something went wrong. Please try again.");

        expect(reddit.remove).toHaveBeenCalledTimes(3);
        expect(deletePost).toHaveBeenCalledOnce();
        await expect(redis.get("panelPostId")).resolves.toBeUndefined();
    });
});

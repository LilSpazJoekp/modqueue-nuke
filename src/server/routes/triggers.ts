import {context} from "@devvit/web/server";
import type {TriggerResponse} from "@devvit/web/shared";
import {Hono} from "hono";

import {ensurePanelPost} from "../services/panelPost.js";

export const triggersRouter = new Hono();

// Subreddits that installed the app before it had a panel only get the upgrade event.
for (const path of ["/internal/triggers/app-install", "/internal/triggers/app-upgrade"]) {
    triggersRouter.post(path, async (c) => {
        await ensurePanelPost(context.subredditName);
        return c.json<TriggerResponse>({status: "ok"}, 200);
    });
}

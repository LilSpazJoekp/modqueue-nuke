import {reddit} from "@devvit/web/server";

import {DEFAULT_RETRY_LIMIT} from "../constants.js";
import type {ActionResult, ByNukeAction, RedditItemId} from "../types.js";
import {isPostId} from "../utils/redditIds.js";
import {getNumberSetting} from "../utils/settings.js";

type ItemAction = {
    action: (id: RedditItemId) => Promise<void>;
    actionName: string;
    ids: RedditItemId[];
};

export async function nukeItems(ids: ByNukeAction<RedditItemId[]>): Promise<ByNukeAction<ActionResult>> {
    const retryLimit = await getNumberSetting("retryLimit") || DEFAULT_RETRY_LIMIT;
    console.log(`Nuking ${ids.Remove.length + ids.Approve.length + ids.IgnoreReports.length} items...`);

    const [Remove, Approve, IgnoreReports] = await Promise.all([
        actionItems({
            action: (id) => reddit.remove(id, false),
            actionName: "removing",
            ids: ids.Remove,
        }, retryLimit),
        actionItems({
            action: (id) => reddit.approve(id),
            actionName: "re-approving",
            ids: ids.Approve,
        }, retryLimit),
        actionItems({
            action: ignoreReports,
            actionName: "ignoring reports on",
            ids: ids.IgnoreReports,
        }, retryLimit),
    ]);
    return {Remove, Approve, IgnoreReports};
}

async function actionItems({action, actionName, ids}: ItemAction, retryLimit: number): Promise<ActionResult> {
    const result: ActionResult = {postCount: 0, commentCount: 0, failedCount: 0};
    await Promise.all(ids.map(async (id) => {
        for (let attempt = 1; attempt <= retryLimit; attempt += 1) {
            try {
                await action(id);
                if (isPostId(id)) {
                    result.postCount += 1;
                } else {
                    result.commentCount += 1;
                }
                return;
            } catch (err) {
                console.error(`Error while ${actionName} ${id} (attempt ${attempt}/${retryLimit})`, err);
            }
        }
        result.failedCount += 1;
    }));
    return result;
}

async function ignoreReports(id: RedditItemId) {
    const item = isPostId(id) ? await reddit.getPostById(id) : await reddit.getCommentById(id);
    await item.ignoreReports();
}

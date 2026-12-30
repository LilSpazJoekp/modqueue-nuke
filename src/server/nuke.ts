import { context, reddit, redis, settings } from "@devvit/web/server";
import type { UiResponse } from "@devvit/web/shared";
import { generateItemCounts, humanList, isPostId, itemsKey, type ModqueueItem } from "./utils";

type ItemId = ModqueueItem["id"];

interface ActionItem {
    action: (id: ItemId) => Promise<void>;
    actionName: string;
    ids: ItemId[];
}

interface ActionResult {
    commentCount: number;
    failedCount: number;
    postCount: number;
}

const DEFAULT_RETRY_LIMIT = 3;

/** Actions the items found by the moderator's last scan. */
export async function nukeItems(): Promise<UiResponse> {
    const { userId } = context;
    if (!userId) {
        throw new Error("userId is required to nuke items");
    }
    const [toRemove, toApprove, toIgnoreReports] = await Promise.all([
        getStoredIds(itemsKey(userId, "Remove")),
        getStoredIds(itemsKey(userId, "Approve")),
        getStoredIds(itemsKey(userId, "IgnoreReports")),
    ]);
    const retryLimit = await settings.get<number>("retryLimit") || DEFAULT_RETRY_LIMIT;
    console.log(`Nuking ${toRemove.length + toApprove.length + toIgnoreReports.length} items...`);

    const [removed, approved, ignoredReports] = await Promise.all([
        actionItems({
            action: (id) => reddit.remove(id, false),
            actionName: "removing",
            ids: toRemove,
        }, retryLimit),
        actionItems({
            action: (id) => reddit.approve(id),
            actionName: "re-approving",
            ids: toApprove,
        }, retryLimit),
        actionItems({
            action: async (id) => {
                const item = isPostId(id) ? await reddit.getPostById(id) : await reddit.getCommentById(id);
                await item.ignoreReports();
            },
            actionName: "ignoring reports on",
            ids: toIgnoreReports,
        }, retryLimit),
    ]);

    // A response can only carry one toast, so every outcome is reported in a single message.
    const messages = [
        successMessage("removed", removed),
        successMessage("re-approved", approved),
        successMessage("ignored reports on", ignoredReports),
        failureMessage(removed, approved, ignoredReports),
    ].filter((message) => message !== "");
    const text = messages.join(". ") || "No items were nuked";
    console.log(text);
    return { showToast: { text, appearance: "neutral" } };
}

async function getStoredIds(key: string): Promise<ItemId[]> {
    const stored = await redis.get(key) || "";
    return stored.split(",").filter((id) => id !== "") as ItemId[];
}

async function actionItems({ action, actionName, ids }: ActionItem, retryLimit: number): Promise<ActionResult> {
    const result: ActionResult = { postCount: 0, commentCount: 0, failedCount: 0 };
    await Promise.all(ids.map(async (id) => {
        for (let attempt = 1; attempt <= retryLimit; attempt++) {
            try {
                await action(id);
                if (isPostId(id)) {
                    result.postCount++;
                } else {
                    result.commentCount++;
                }
                return;
            } catch (e) {
                console.error(`Error while ${actionName} ${id} (attempt ${attempt}/${retryLimit})`, e);
            }
        }
        result.failedCount++;
    }));
    return result;
}

function successMessage(actionName: string, { postCount, commentCount }: ActionResult): string {
    const totalCount = postCount + commentCount;
    if (totalCount === 0) {
        return "";
    }
    return `Successfully ${actionName} ${totalCount} ${totalCount === 1 ? "item" : "items"} ${generateItemCounts(
        { name: postCount === 1 ? "Post" : "Posts", count: postCount },
        { name: commentCount === 1 ? "Comment" : "Comments", count: commentCount },
    )}`;
}

function failureMessage(removed: ActionResult, approved: ActionResult, ignoredReports: ActionResult): string {
    const failures: string[] = [];
    if (removed.failedCount > 0) {
        failures.push(`remove ${removed.failedCount} items`);
    }
    if (approved.failedCount > 0) {
        failures.push(`re-approve ${approved.failedCount} items`);
    }
    if (ignoredReports.failedCount > 0) {
        failures.push(`ignore reports on ${ignoredReports.failedCount} items`);
    }
    return failures.length > 0 ? `Failed to ${humanList(failures)}` : "";
}

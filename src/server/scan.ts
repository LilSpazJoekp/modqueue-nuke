import { context, reddit, redis } from "@devvit/web/server";
import type { UiResponse } from "@devvit/web/shared";
import { confirmNukeForm, type ControlPanelValues } from "./forms";
import {
    evaluateKeywordMatch,
    formatAge,
    generateItemCounts,
    isPost,
    itemsKey,
    type ModqueueItem,
} from "./utils";

type Subreddit = Awaited<ReturnType<typeof reddit.getCurrentSubreddit>>;

/** Scans the modqueue and asks the moderator to confirm nuking the items that match. */
export async function scanModqueue(values: ControlPanelValues): Promise<UiResponse> {
    const { userId } = context;
    const subreddit = await reddit.getCurrentSubreddit();
    const moderator = userId ? await reddit.getUserById(userId) : undefined;
    const permissions = await moderator?.getModPermissionsForSubreddit(subreddit.name) ?? [];
    if (!userId || !(permissions.includes("all") || permissions.includes("posts"))) {
        return toast(
            "You do not have the necessary permissions to nuke the modqueue! You must have at least 'posts' permissions.",
        );
    }
    const itemType = values.itemType?.[0];
    if (itemType === undefined) {
        return toast("You must select a type of item to nuke");
    }

    try {
        const moderators = (await subreddit.getModerators().all()).map(({ username }) => username);
        const items = await getModqueueItems(subreddit, itemType, values.scanLimit);
        const itemsToRemove: ModqueueItem[] = [];
        const itemsToApprove: ModqueueItem[] = [];
        const itemsToIgnoreReports: ModqueueItem[] = [];

        for (const item of items) {
            const handlePreviouslyApproved = values.ignorePreviouslyApproved
                || values.reapprovePreviouslyApproved
                || values.ignoreReportsPreviouslyApproved;
            if (handlePreviouslyApproved && item.isApproved()) {
                logSkip(item, "it was previously approved");
                if (values.reapprovePreviouslyApproved) {
                    itemsToApprove.push(item);
                }
                if (values.ignoreReportsPreviouslyApproved && isPost(item)) {
                    itemsToIgnoreReports.push(item);
                }
                continue;
            }
            const skipReason = getSkipReason(item, values, moderators);
            if (skipReason) {
                logSkip(item, skipReason);
                continue;
            }
            itemsToRemove.push(item);
        }

        const checkedMessage = `Checked ${items.length} items in the modqueue`;
        console.log(checkedMessage);
        if (itemsToRemove.length + itemsToApprove.length + itemsToIgnoreReports.length === 0) {
            return toast(`${checkedMessage}. No items found to nuke`);
        }

        await Promise.all([
            redis.set(itemsKey(userId, "Remove"), joinIds(itemsToRemove)),
            redis.set(itemsKey(userId, "Approve"), joinIds(itemsToApprove)),
            redis.set(itemsKey(userId, "IgnoreReports"), joinIds(itemsToIgnoreReports)),
        ]);

        return {
            showToast: checkedMessage,
            showForm: {
                name: "confirmNuke",
                form: confirmNukeForm(describeNuke(itemsToRemove, itemsToApprove, itemsToIgnoreReports)),
            },
        };
    } catch (e) {
        console.error(e);
        return toast("An error occurred scanning the modqueue");
    }
}

function toast(text: string): UiResponse {
    return { showToast: { text, appearance: "neutral" } };
}

function joinIds(items: ModqueueItem[]): string {
    return items.map(({ id }) => id).join(",");
}

async function getModqueueItems(
    subreddit: Subreddit,
    itemType: string,
    scanLimit: number | undefined,
): Promise<ModqueueItem[]> {
    const limit = scanLimit && scanLimit > 0 ? { limit: scanLimit } : {};
    const [comments, posts] = await Promise.all([
        itemType === "post" ? [] : subreddit.getModQueue({ type: "comment", ...limit }).all(),
        itemType === "comment" ? [] : subreddit.getModQueue({ type: "post", ...limit }).all(),
    ]);
    return [...comments, ...posts];
}

function logSkip(item: ModqueueItem, reason: string): void {
    const itemType = isPost(item) ? "post" : "comment";
    console.log(`Skipping ${itemType} id: ${item.id.split("_")[1]} by u/${item.authorName} because ${reason}`);
}

/** Returns why the item doesn't match the filters, or undefined if it should be removed. */
function getSkipReason(
    item: ModqueueItem,
    values: ControlPanelValues,
    moderators: string[],
): string | undefined {
    // Enabling a filter without giving it a value matches nothing.
    const maxScore = values.maxScore ?? NaN;
    const minAge = values.minAge ?? NaN;
    const minReports = values.minReports ?? NaN;

    if (values.checkScore && !(item.score <= maxScore)) {
        return `the score is too high ${generateItemCounts({ name: "Score", count: item.score })}`;
    }
    if (values.checkAge && !(item.createdAt.getTime() <= Date.now() - minAge * 60 * 60 * 1000)) {
        return `it isn't old enough ${generateItemCounts({ name: "Age", value: formatAge(item) })}`;
    }
    const reportCount = isPost(item) ? item.numberOfReports : item.numReports;
    if (values.checkReports && !(reportCount >= minReports)) {
        return `report count is too low ${generateItemCounts({ name: "Reports", count: reportCount })}`;
    }
    if (values.ignoreSticky && item.isStickied()) {
        return "it is stickied";
    }
    if (values.keywords) {
        const body = item.body ?? "";
        const text = isPost(item) ? `${item.title}\n${body}` : body;
        if (!evaluateKeywordMatch(values.useRegex ?? false, values.keywords, text)) {
            return "the title/body doesn't contain the specified keywords";
        }
    }
    if (values.reportKeywords) {
        const reports = [
            ...(values.ignoreUserReports ? [] : item.userReportReasons),
            ...item.modReportReasons,
        ];
        if (!evaluateKeywordMatch(values.reportUseRegex ?? false, values.reportKeywords, reports.join("\n"))) {
            return "its reports doesn't contain the specified keywords";
        }
    }
    if (values.ignoreModerator && (moderators.includes(item.authorName) || item.distinguishedBy)) {
        return "the author is a moderator or distinguished";
    }
    if (values.ignoreVisible && isVisible(item)) {
        return "it is visible";
    }
    return undefined;
}

function isVisible(item: ModqueueItem): boolean {
    const filteredByAutomod = isPost(item) && item.removedByCategory === "automod_filtered";
    return !(item.spam || item.removed || filteredByAutomod);
}

function describeNuke(
    itemsToRemove: ModqueueItem[],
    itemsToApprove: ModqueueItem[],
    itemsToIgnoreReports: ModqueueItem[],
): string {
    const actions = [
        describeAction(itemsToRemove, "remove"),
        describeAction(itemsToApprove, "re-approve"),
        describeAction(itemsToIgnoreReports, "ignore reports on"),
    ].filter((action) => action !== "");
    const lastAction = actions.pop();
    const leading = actions.length > 0 ? `${actions.join(", ")}${actions.length > 1 ? ", and " : " and "}` : "";
    return `Found ${leading}${lastAction}. Are you sure you want to nuke these items?`;
}

function describeAction(items: ModqueueItem[], action: string): string {
    if (items.length === 0) {
        return "";
    }
    const postCount = items.filter(isPost).length;
    return `${items.length} item${items.length > 1 ? "s" : ""} to ${action} ${generateItemCounts(
        { name: "Posts", count: postCount },
        { name: "Comments", count: items.length - postCount },
    )}`;
}

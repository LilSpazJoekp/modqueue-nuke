import type {ActionResult, ByNukeAction, RedditItem} from "../types.js";
import {isPostItem} from "../utils/items.js";
import {formatDetails, humanList} from "../utils/text.js";

/** Describes what a nuke would do, for the moderator to confirm. */
export function buildConfirmMessage({Remove, Approve, IgnoreReports}: ByNukeAction<RedditItem[]>) {
    const actions = [
        describeAction(Remove, "remove"),
        describeAction(Approve, "re-approve"),
        describeAction(IgnoreReports, "ignore reports on"),
    ].filter((action) => action !== "");
    return `Found ${humanList(actions)}. Are you sure you want to nuke these items?`;
}

/** Describes what a nuke did, including anything that failed. */
export function buildResultMessage(results: ByNukeAction<ActionResult>) {
    return [
        describeSuccess("removed", results.Remove),
        describeSuccess("re-approved", results.Approve),
        describeSuccess("ignored reports on", results.IgnoreReports),
        describeFailures(results),
    ].filter((message) => message !== "").join(". ") || "No items were nuked";
}

function describeAction(items: RedditItem[], action: string) {
    if (items.length === 0) {
        return "";
    }
    const postCount = items.filter(isPostItem).length;
    return `${items.length} item${items.length > 1 ? "s" : ""} to ${action} ${formatDetails(
        {name: "Posts", count: postCount},
        {name: "Comments", count: items.length - postCount},
    )}`;
}

function describeSuccess(actionName: string, {postCount, commentCount}: ActionResult) {
    const totalCount = postCount + commentCount;
    if (totalCount === 0) {
        return "";
    }
    return `Successfully ${actionName} ${totalCount} ${totalCount === 1 ? "item" : "items"} ${formatDetails(
        {name: postCount === 1 ? "Post" : "Posts", count: postCount},
        {name: commentCount === 1 ? "Comment" : "Comments", count: commentCount},
    )}`;
}

function describeFailures({Remove, Approve, IgnoreReports}: ByNukeAction<ActionResult>) {
    const failures: string[] = [];
    if (Remove.failedCount > 0) {
        failures.push(`remove ${Remove.failedCount} items`);
    }
    if (Approve.failedCount > 0) {
        failures.push(`re-approve ${Approve.failedCount} items`);
    }
    if (IgnoreReports.failedCount > 0) {
        failures.push(`ignore reports on ${IgnoreReports.failedCount} items`);
    }
    return failures.length > 0 ? `Failed to ${humanList(failures)}` : "";
}

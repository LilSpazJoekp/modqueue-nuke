import type {ControlPanelValues, RedditItem} from "../types.js";
import {formatAge} from "../utils/age.js";
import {matchesAuthors} from "../utils/authors.js";
import {getReportCount, isPostItem, isVisible} from "../utils/items.js";
import {matchesKeywords} from "../utils/keywords.js";
import {formatDetails} from "../utils/text.js";

const HOUR_IN_MILLISECONDS = 60 * 60 * 1000;

/** Returns why the item doesn't match the filters, or undefined if it should be removed. */
export function getSkipReason(
    item: RedditItem,
    values: ControlPanelValues,
    moderators: string[],
): string | undefined {
    // Enabling a filter without giving it a value matches nothing.
    const maxScore = values.maxScore ?? NaN;
    const minAge = values.minAge ?? NaN;
    const minReports = values.minReports ?? NaN;

    if (values.checkScore && !(item.score <= maxScore)) {
        return `the score is too high ${formatDetails({name: "Score", count: item.score})}`;
    }
    if (values.checkAge && !(item.createdAt.getTime() <= Date.now() - minAge * HOUR_IN_MILLISECONDS)) {
        return `it isn't old enough ${formatDetails({name: "Age", value: formatAge(item.createdAt)})}`;
    }
    const reportCount = getReportCount(item);
    if (values.checkReports && !(reportCount >= minReports)) {
        return `report count is too low ${formatDetails({name: "Reports", count: reportCount})}`;
    }
    if (values.ignoreSticky && item.isStickied()) {
        return "it is stickied";
    }
    if (values.authors && !matchesAuthors(values.authors, item.authorName)) {
        return "the author isn't one of the specified authors";
    }
    if (values.keywords) {
        const body = item.body ?? "";
        const text = isPostItem(item) ? `${item.title}\n${body}` : body;
        if (!matchesKeywords(values.keywords, text, values.useRegex)) {
            return "the title/body doesn't contain the specified keywords";
        }
    }
    if (values.reportKeywords) {
        const reports = [
            ...(values.ignoreUserReports ? [] : item.userReportReasons),
            ...item.modReportReasons,
        ];
        if (!matchesKeywords(values.reportKeywords, reports.join("\n"), values.reportUseRegex)) {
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

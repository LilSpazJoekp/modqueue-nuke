import type {ItemCounts, NukeSummary, ScanSummary} from "../shared/api.js";
import type {ByNukeAction} from "../server/types.js";
import {RequestError} from "./api.js";
import {joinList, pluralize} from "./format.js";

const MAX_FAILURES = 5;
const RETRY_DELAY_IN_MILLISECONDS = 2000;

/** How many items the nuke acted on, not counting the ones that failed or were skipped. */
export function nukedCount({results: {Remove, Approve, IgnoreReports}}: NukeSummary) {
    // The same post can be re-approved and have its reports ignored.
    return total(Remove) + Math.max(total(Approve), total(IgnoreReports));
}

export function total({commentCount, postCount}: ItemCounts) {
    return commentCount + postCount;
}

/** Describes what happens to the items, such as "remove 1 post and 2 comments". */
export function describeActions(counts: ByNukeAction<ItemCounts>, verbs: ByNukeAction<string>) {
    const parts = (["Remove", "Approve", "IgnoreReports"] as const)
        .filter((action) => total(counts[action]) > 0)
        .map((action) => {
            const {commentCount, postCount} = counts[action];
            const details = [
                ...(postCount > 0 ? [pluralize(postCount, "post")] : []),
                ...(commentCount > 0 ? [pluralize(commentCount, "comment")] : []),
            ];
            return `${verbs[action]} ${joinList(details)}`;
        });
    return joinList(parts);
}

/**
 * Keeps asking the server to continue a scan or nuke until it's finished or stopped. Each request is short, and the
 * server picks up where the last one left off, so a failed request is just sent again.
 */
export async function runToEnd<T extends ScanSummary | NukeSummary>(
    continueRun: () => Promise<T>,
    onProgress: (run: T) => void,
    signal: AbortSignal,
    delay = RETRY_DELAY_IN_MILLISECONDS,
) {
    let failures = 0;
    let lastProgress = -1;
    while (!signal.aborted) {
        try {
            const run = await continueRun();
            failures = 0;
            onProgress(run);
            if (run.finishedAt) {
                return;
            }
            const progress = "handledCount" in run ? run.handledCount : run.checkedCount;
            if (progress === lastProgress) {
                // Another request is still working on it, from another tab or one that got cut off.
                await wait(delay);
            }
            lastProgress = progress;
        } catch (err) {
            failures += 1;
            if (failures >= MAX_FAILURES || err instanceof RequestError && !err.canRetry) {
                throw err;
            }
            await wait(delay * failures);
        }
    }
}

function wait(milliseconds: number) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

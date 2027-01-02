import {reddit} from "@devvit/web/server";

import {DEFAULT_RETRY_LIMIT} from "../constants.js";
import type {ActionResult, ByNukeAction, Matches, NukeAction, Outcomes, RedditItemId} from "../types.js";
import {isPostId} from "../utils/redditIds.js";
import {getNumberSetting} from "../utils/settings.js";
import {matchEntries} from "./matches.js";

const ACTIONS: ByNukeAction<{run: (id: RedditItemId) => Promise<void>; name: string}> = {
    Remove: {run: (id) => reddit.remove(id, false), name: "removing"},
    Approve: {run: (id) => reddit.approve(id), name: "re-approving"},
    IgnoreReports: {run: ignoreReports, name: "ignoring reports on"},
};

/** Takes each item's actions, retrying the ones that fail. */
export async function nukeItems(matches: Matches): Promise<Outcomes> {
    const retryLimit = await getNumberSetting("retryLimit") || DEFAULT_RETRY_LIMIT;
    const entries = matchEntries(matches);
    console.log(`Nuking ${entries.length} items...`);

    const outcomes: Outcomes = {};
    await Promise.all(entries.map(async ([id, {actions}]) => {
        const succeeded = await Promise.all(actions.map((action) => takeAction(action, id, retryLimit)));
        outcomes[id] = {
            done: actions.filter((_, index) => succeeded[index]),
            failed: actions.filter((_, index) => !succeeded[index]),
        };
    }));
    return outcomes;
}

export function countOutcomes(outcomes: Outcomes): ByNukeAction<ActionResult> {
    const results = noResults();
    for (const [id, {done, failed}] of Object.entries(outcomes)) {
        for (const action of done) {
            results[action][isPostId(id) ? "postCount" : "commentCount"] += 1;
        }
        for (const action of failed) {
            results[action].failedCount += 1;
        }
    }
    return results;
}

export function noResults(): ByNukeAction<ActionResult> {
    return {
        Remove: {postCount: 0, commentCount: 0, failedCount: 0},
        Approve: {postCount: 0, commentCount: 0, failedCount: 0},
        IgnoreReports: {postCount: 0, commentCount: 0, failedCount: 0},
    };
}

async function takeAction(action: NukeAction, id: RedditItemId, retryLimit: number) {
    const {run, name} = ACTIONS[action];
    for (let attempt = 1; attempt <= retryLimit; attempt += 1) {
        try {
            await run(id);
            return true;
        } catch (err) {
            console.error(`Error while ${name} ${id} (attempt ${attempt}/${retryLimit})`, err);
        }
    }
    return false;
}

async function ignoreReports(id: RedditItemId) {
    const item = isPostId(id) ? await reddit.getPostById(id) : await reddit.getCommentById(id);
    await item.ignoreReports();
}

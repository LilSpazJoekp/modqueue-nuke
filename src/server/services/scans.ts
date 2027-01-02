import {context, redis} from "@devvit/web/server";

import type {Breakdown, ScanDetail, ScanSummary} from "../../shared/api.js";
import {PANEL_STEP_TIME_IN_MILLISECONDS, UNSAVED_SCAN_LIFETIME_IN_MILLISECONDS} from "../constants.js";
import type {ControlPanelValues, ItemType, Matches, RedditItem, RedditItemId} from "../types.js";
import {logDuration} from "../utils/timing.js";
import {buildBreakdown} from "./breakdown.js";
import {LOCKED, withLock} from "./lock.js";
import {countMatches, NUKE_ACTIONS, noItemCounts, toMatches} from "./matches.js";
import {getModeratorNames, loadModqueuePage, sortItems} from "./modqueue.js";
import {getRecord, getRecords, setRecord, toFields} from "./records.js";

/** How far a scan got through one of the modqueue's listings. */
type QueueProgress = {
    after?: RedditItemId;
    checkedCount: number;
    done: boolean;
};

/** A scan as it's stored, with what's needed to pick it back up. */
export type ScanRecord = ScanSummary & {
    /** The nuke this scan was used for. The scan then only exists until that nuke ends. */
    nukeId?: string;
    progress: Record<ItemType, QueueProgress>;
};

const SCANS_KEY = "scans";

export async function createScan(values: ControlPanelValues): Promise<ScanSummary> {
    const itemType = values.itemType?.[0];
    const scan: ScanRecord = {
        id: crypto.randomUUID(),
        name: "",
        createdAt: Date.now(),
        createdBy: context.username ?? "",
        saved: false,
        values,
        checkedCount: 0,
        itemCount: 0,
        matched: noItemCounts(),
        progress: {
            comment: {checkedCount: 0, done: itemType === "post"},
            post: {checkedCount: 0, done: itemType === "comment"},
        },
    };
    await setScan(scan);
    await redis.zAdd(SCANS_KEY, {member: scan.id, score: scan.createdAt});
    return toSummary(scan);
}

/**
 * Checks more of the modqueue and returns how far the scan got. Progress is stored after every page, so this can be
 * called until the scan is finished no matter how big the modqueue is, and a request that's cut off loses nothing.
 */
export async function continueScan(id: string, subredditName: string): Promise<ScanSummary | undefined> {
    const result = await withLock(`scan:${id}`, async () => {
        const scan = await getScan(id);
        if (!scan || scan.finishedAt) {
            return scan;
        }
        const deadline = Date.now() + PANEL_STEP_TIME_IN_MILLISECONDS;
        const [moderators, checkedIds] = await Promise.all([
            scan.values.ignoreModerator ? getModeratorNames(subredditName) : [],
            redis.hKeys(getCheckedKey(id)),
        ]);
        const checked = new Set(checkedIds);
        while (getUnfinishedTypes(scan).length > 0 && Date.now() < deadline) {
            await checkNextPages(scan, subredditName, moderators, checked);
        }
        if (getUnfinishedTypes(scan).length === 0) {
            await finishScan(scan);
        }
        return scan;
    });
    const scan = result === LOCKED ? await getScan(id) : result;
    return scan && toSummary(scan);
}

/** Saves a finished scan to nuke later. */
export function saveScan(id: string, name: string) {
    return withLock(`scan:${id}`, async (): Promise<ScanSummary | undefined> => {
        const scan = await getScan(id);
        if (!scan?.finishedAt || scan.nukeId) {
            return undefined;
        }
        scan.name = name;
        scan.saved = true;
        await setScan(scan);
        return toSummary(scan);
    });
}

/** Deletes a scan, unless a nuke is using it. */
export function discardScan(id: string) {
    return withLock(`scan:${id}`, async () => {
        const scan = await getScan(id);
        if (!scan || scan.nukeId) {
            return undefined;
        }
        await deleteScan(id);
        return {};
    });
}

export async function listScans(): Promise<ScanSummary[]> {
    const ids = (await redis.zRange(SCANS_KEY, 0, -1, {by: "rank", reverse: true})).map(({member}) => member);
    const scans = await getRecords<ScanRecord>(ids.map(getScanKey));
    const unsavedBefore = Date.now() - UNSAVED_SCAN_LIFETIME_IN_MILLISECONDS;
    const isExpired = ({createdAt, nukeId, saved}: ScanRecord) => !saved && !nukeId && createdAt < unsavedBefore;
    await Promise.all(scans.filter(isExpired).map(({id}) => deleteScan(id)));
    return scans.filter((scan) => !isExpired(scan) && !scan.nukeId).map(toSummary);
}

export async function getScanDetail(id: string): Promise<ScanDetail | undefined> {
    const scan = await getScan(id);
    if (!scan || scan.nukeId) {
        return undefined;
    }
    const breakdown = await getRecord<Breakdown>(getBreakdownKey(id));
    return {...toSummary(scan), ...(breakdown ?? {authors: [], posts: []})};
}

export function getScan(id: string) {
    return getRecord<ScanRecord>(getScanKey(id));
}

export function setScan(scan: ScanRecord) {
    return setRecord(getScanKey(scan.id), scan);
}

export async function getScanMatches(id: string) {
    const fields = await redis.hGetAll(getMatchesKey(id));
    return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, JSON.parse(value)])) as Matches;
}

export async function deleteScan(id: string) {
    await redis.del(getScanKey(id), getMatchesKey(id), getCheckedKey(id), getBreakdownKey(id));
    await redis.zRem(SCANS_KEY, [id]);
}

/** Checks the next page of each listing that has more. */
async function checkNextPages(scan: ScanRecord, subredditName: string, moderators: string[], checked: Set<string>) {
    const {scanLimit} = scan.values;
    const limit = scanLimit && scanLimit > 0 ? scanLimit : Infinity;
    const pages = await logDuration("Loading modqueue pages", () => Promise.all(
        getUnfinishedTypes(scan).map(async (type) => ({
            type,
            page: await loadModqueuePage(subredditName, type, scan.progress[type].after),
        })),
    ));

    const newItems: RedditItem[] = [];
    for (const {type, page} of pages) {
        const progress = scan.progress[type];
        const items = page.items
            .filter((item) => !checked.has(item.id))
            .slice(0, limit - progress.checkedCount);
        const after = page.items.at(-1)?.id;
        const checkedCount = progress.checkedCount + items.length;
        scan.progress[type] = {
            ...(after ? {after} : {}),
            checkedCount,
            // A page with nothing new means the modqueue changed and Reddit started over, which would never end.
            done: !page.hasMore || items.length === 0 || checkedCount >= limit,
        };
        newItems.push(...items);
    }

    const matches = toMatches(sortItems(newItems, scan.values, moderators));
    const matched = countMatches(matches);
    for (const action of NUKE_ACTIONS) {
        scan.matched[action].commentCount += matched[action].commentCount;
        scan.matched[action].postCount += matched[action].postCount;
    }
    scan.checkedCount += newItems.length;
    scan.itemCount += Object.keys(matches).length;

    // The scan is stored after its matches, so if the request is cut off in between, the page is checked again.
    if (Object.keys(matches).length > 0) {
        await redis.hSet(getMatchesKey(scan.id), toFields(matches));
    }
    await setScan(scan);
    if (newItems.length > 0) {
        await redis.hSet(getCheckedKey(scan.id), Object.fromEntries(newItems.map(({id}) => [id, ""])));
        newItems.forEach(({id}) => checked.add(id));
    }
}

async function finishScan(scan: ScanRecord) {
    await setRecord(getBreakdownKey(scan.id), await buildBreakdown(await getScanMatches(scan.id)));
    scan.finishedAt = Date.now();
    await setScan(scan);
    await redis.del(getCheckedKey(scan.id));
    console.log(`Checked ${scan.checkedCount} items in the modqueue and matched ${scan.itemCount}`);
}

function getUnfinishedTypes({progress}: ScanRecord) {
    return (["comment", "post"] as const).filter((type) => !progress[type].done);
}

function toSummary({nukeId: _nukeId, progress: _progress, ...summary}: ScanRecord): ScanSummary {
    return summary;
}

function getScanKey(id: string) {
    return `scan:${id}`;
}

function getMatchesKey(id: string) {
    return `scan:${id}:matches`;
}

function getCheckedKey(id: string) {
    return `scan:${id}:checked`;
}

function getBreakdownKey(id: string) {
    return `scan:${id}:breakdown`;
}

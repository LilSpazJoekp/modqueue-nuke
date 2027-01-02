import {context, redis} from "@devvit/web/server";

import type {Analytics, Breakdown, NukeDetail, NukeSummary} from "../../shared/api.js";
import {NUKE_BATCH_SIZE, PANEL_STEP_TIME_IN_MILLISECONDS} from "../constants.js";
import type {Matches, Outcomes} from "../types.js";
import {buildBreakdown, mergeBreakdowns} from "./breakdown.js";
import {getItemsById} from "./items.js";
import {LOCKED, withLock} from "./lock.js";
import {matchEntries} from "./matches.js";
import {countOutcomes, noResults, nukeItems} from "./nuke.js";
import {getRecord, getRecords, setRecord, toFields} from "./records.js";
import {deleteScan, getScan, getScanMatches, setScan} from "./scans.js";
import type {StoredScan} from "./storedMatches.js";

/** A nuke as it's stored. The ones from the form have no scan to continue from. */
type NukeRecord = NukeSummary & {
    scanId?: string;
};

const NUKES_KEY = "nukes";
/** How many authors and posts the analytics have at most, which keeps them below Devvit's limit of 10 MB. */
const MAX_ANALYTICS_LENGTH = 10_000;

/** Starts nuking what a finished scan matched, or returns the nuke that was already started for it. */
export async function startNuke(scanId: string): Promise<NukeSummary | typeof LOCKED | undefined> {
    const result = await withLock(`scan:${scanId}`, async () => {
        const scan = await getScan(scanId);
        if (scan?.nukeId) {
            return getRecord<NukeRecord>(getNukeKey(scan.nukeId));
        }
        if (!scan?.finishedAt || scan.itemCount === 0) {
            return undefined;
        }
        const nuke: NukeRecord = {
            id: crypto.randomUUID(),
            scanId,
            name: scan.name,
            createdAt: Date.now(),
            createdBy: context.username ?? "",
            values: scan.values,
            checkedCount: scan.checkedCount,
            itemCount: scan.itemCount,
            handledCount: 0,
            skippedCount: 0,
            results: noResults(),
        };
        await addNuke(nuke);
        await setScan({...scan, nukeId: nuke.id});
        return nuke;
    });
    return result === LOCKED ? LOCKED : result && toSummary(result);
}

/** Nukes more of the items and returns how far the nuke got. Like a scan, it can be continued until it's finished. */
export async function continueNuke(id: string): Promise<NukeSummary | undefined> {
    const result = await withLock(`nuke:${id}`, async () => {
        const nuke = await getRecord<NukeRecord>(getNukeKey(id));
        if (!nuke?.scanId || nuke.finishedAt) {
            return nuke;
        }
        const deadline = Date.now() + PANEL_STEP_TIME_IN_MILLISECONDS;
        const [matches, outcomes] = await Promise.all([getScanMatches(nuke.scanId), getOutcomes(id)]);
        const remaining = matchEntries(matches).filter(([itemId]) => !(itemId in outcomes));
        while (remaining.length > 0 && Date.now() < deadline) {
            const batch: Matches = Object.fromEntries(remaining.splice(0, NUKE_BATCH_SIZE));
            const batchOutcomes = await nukeUnhandledItems(batch);
            await redis.hSet(getOutcomesKey(id), toFields(batchOutcomes));
            Object.assign(outcomes, batchOutcomes);
        }
        setProgress(nuke, outcomes);
        if (remaining.length === 0) {
            await finishNuke(nuke, matches, outcomes);
            await Promise.all([deleteScan(nuke.scanId), redis.del(getOutcomesKey(id))]);
        } else {
            await setRecord(getNukeKey(id), nuke);
        }
        return nuke;
    });
    const nuke = result === LOCKED ? await getRecord<NukeRecord>(getNukeKey(id)) : result;
    return nuke && toSummary(nuke);
}

/** Adds a nuke that was done from the form to the history. */
export async function recordFormNuke(
    {checkedCount, matches, values}: StoredScan,
    outcomes: Outcomes,
    startedAt: number,
) {
    const nuke: NukeRecord = {
        id: crypto.randomUUID(),
        name: "",
        createdAt: startedAt,
        createdBy: context.username ?? "",
        values,
        checkedCount,
        itemCount: Object.keys(matches).length,
        handledCount: 0,
        skippedCount: 0,
        results: noResults(),
    };
    setProgress(nuke, outcomes);
    await finishNuke(nuke, matches, outcomes);
    await redis.zAdd(NUKES_KEY, {member: nuke.id, score: nuke.createdAt});
}

/** Lists nukes, newest first. */
export async function listNukes(offset: number, count: number) {
    const [members, nukeCount] = await Promise.all([
        redis.zRange(NUKES_KEY, offset, offset + count - 1, {by: "rank", reverse: true}),
        redis.zCard(NUKES_KEY),
    ]);
    const nukes = await getRecords<NukeRecord>(members.map(({member}) => getNukeKey(member)));
    return {nukes: nukes.map(toSummary), nukeCount};
}

export async function getNukeDetail(id: string): Promise<NukeDetail | undefined> {
    const nuke = await getRecord<NukeRecord>(getNukeKey(id));
    if (!nuke) {
        return undefined;
    }
    const breakdown = await getRecord<Breakdown>(getBreakdownKey(id));
    return {...toSummary(nuke), ...(breakdown ?? {authors: [], posts: []})};
}

/** Adds up the nukes started at or after the given time. */
export async function getAnalytics(since: number): Promise<Analytics> {
    const ids = (await redis.zRange(NUKES_KEY, since, Date.now(), {by: "score"})).map(({member}) => member);
    const [nukes, breakdowns] = await Promise.all([
        getRecords<NukeRecord>(ids.map(getNukeKey)),
        getRecords<Breakdown>(ids.map(getBreakdownKey)),
    ]);
    const {authors, posts} = mergeBreakdowns(breakdowns);
    return {
        nukes: nukes.map(toSummary),
        authors: authors.slice(0, MAX_ANALYTICS_LENGTH),
        posts: posts.slice(0, MAX_ANALYTICS_LENGTH),
    };
}

async function addNuke(nuke: NukeRecord) {
    await setRecord(getNukeKey(nuke.id), nuke);
    await redis.zAdd(NUKES_KEY, {member: nuke.id, score: nuke.createdAt});
}

/**
 * Nukes the items that nobody handled since the scan. A saved scan can be old, and nuking an item that a moderator
 * approved after it would undo their decision.
 */
async function nukeUnhandledItems(matches: Matches): Promise<Outcomes> {
    const items = await getItemsById(Object.keys(matches));
    const outcomes: Outcomes = {};
    const unhandled = {...matches};
    for (const {id, approvedAtUtc} of items) {
        if (matches[id] && matches[id].approvedAt !== approvedAtUtc) {
            console.log(`Skipping ${id} because it was handled after the scan`);
            outcomes[id] = {done: [], failed: []};
            delete unhandled[id];
        }
    }
    return {...outcomes, ...await nukeItems(unhandled)};
}

function setProgress(nuke: NukeRecord, outcomes: Outcomes) {
    const all = Object.values(outcomes);
    nuke.handledCount = all.length;
    nuke.skippedCount = all.filter(({done, failed}) => done.length === 0 && failed.length === 0).length;
    nuke.results = countOutcomes(outcomes);
}

/** Stores the nuke's stats, which cover the items it removed. */
async function finishNuke(nuke: NukeRecord, matches: Matches, outcomes: Outcomes) {
    const removed = Object.fromEntries(
        matchEntries(matches).filter(([id]) => outcomes[id]?.done.includes("Remove")),
    ) as Matches;
    await setRecord(getBreakdownKey(nuke.id), await buildBreakdown(removed));
    nuke.finishedAt = Date.now();
    await setRecord(getNukeKey(nuke.id), nuke);
}

async function getOutcomes(id: string) {
    const fields = await redis.hGetAll(getOutcomesKey(id));
    return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, JSON.parse(value)])) as Outcomes;
}

function toSummary({scanId: _scanId, ...summary}: NukeRecord): NukeSummary {
    return summary;
}

function getNukeKey(id: string) {
    return `nuke:${id}`;
}

function getOutcomesKey(id: string) {
    return `nuke:${id}:outcomes`;
}

function getBreakdownKey(id: string) {
    return `nuke:${id}:breakdown`;
}

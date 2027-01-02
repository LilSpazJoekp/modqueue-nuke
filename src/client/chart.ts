import type {NukeSummary} from "../shared/api.js";

export type Period = {
    label: string;
    start: Date;
    nukes: NukeSummary[];
};

/** What the chart's bars are split into. */
export type Split = "moderator" | "type";
/** Which removed items the chart counts when it's split by moderator. */
export type Counted = "all" | "comments" | "posts";

/** One color of the chart, with its count for each period. */
export type Series = {
    name: string;
    /** Which of the chart's colors it has, so that a moderator keeps theirs no matter what's counted. */
    slot: number;
    total: number;
    counts: number[];
    /** How many of the counts are posts, if the comments and posts of each moderator are told apart. */
    postCounts?: number[];
};

/** How many colors the chart has that can be told apart. */
const SLOT_COUNT = 8;

/** Splits the removed items of each period by comments and posts, or by the moderator who nuked them. */
export function buildSeries(periods: Period[], split: Split, counted: Counted): Series[] {
    const count = (slot: number, name: string, countNuke: (nuke: NukeSummary) => number): Series => {
        const counts = periods.map(({nukes}) => nukes.reduce((sum, nuke) => sum + countNuke(nuke), 0));
        return {name, slot, counts, total: counts.reduce((sum, value) => sum + value, 0)};
    };
    if (split === "type") {
        return [
            count(0, "Comments", (nuke) => countRemoved(nuke, "comments")),
            count(1, "Posts", (nuke) => countRemoved(nuke, "posts")),
        ];
    }

    const countBy = (slot: number, name: string, isTheirs: (nuke: NukeSummary) => boolean): Series => {
        const countTheirs = (kind: Counted) => count(
            slot, name, (nuke) => isTheirs(nuke) ? countRemoved(nuke, kind) : 0,
        );
        return {...countTheirs(counted), ...(counted === "all" ? {postCounts: countTheirs("posts").counts} : {})};
    };
    const totals = new Map<string, number>();
    for (const nuke of periods.flatMap(({nukes}) => nukes)) {
        totals.set(nuke.createdBy, (totals.get(nuke.createdBy) ?? 0) + countRemoved(nuke, "all"));
    }
    const moderators = [...totals].sort(([, a], [, b]) => b - a).map(([name]) => name);
    const named = moderators.length > SLOT_COUNT ? moderators.slice(0, SLOT_COUNT - 1) : moderators;
    const others = new Set(moderators.slice(named.length));
    return [
        ...named.map((name, slot) => countBy(slot, `u/${name}`, (nuke) => nuke.createdBy === name)),
        ...(others.size > 0
            ? [countBy(SLOT_COUNT, `${others.size} others`, (nuke) => others.has(nuke.createdBy))]
            : []),
    ];
}

function countRemoved({results: {Remove}}: NukeSummary, counted: Counted) {
    return (counted === "posts" ? 0 : Remove.commentCount) + (counted === "comments" ? 0 : Remove.postCount);
}

/** Groups the nukes by day for a month, by week for a quarter, or by month for anything longer. */
export function groupByPeriod(nukes: NukeSummary[], days: number, now = new Date()): Period[] {
    const first = new Date(Math.min(now.getTime(), ...nukes.map(({createdAt}) => createdAt)));
    const periods: Period[] = [];
    if (days > 0) {
        const step = days > 31 ? 7 : 1;
        for (let daysAgo = Math.ceil(days / step) * step - step; daysAgo >= 0; daysAgo -= step) {
            const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo - (step - 1));
            periods.push({start, nukes: [], label: formatDay(start, step === 7 ? "Week of " : "")});
        }
    } else {
        for (let month = first.getMonth(), year = first.getFullYear(); ; month += 1) {
            const start = new Date(year, month, 1);
            if (start > now) {
                break;
            }
            periods.push({
                start, nukes: [], label: start.toLocaleDateString(undefined, {month: "short", year: "numeric"}),
            });
        }
    }
    for (const nuke of nukes) {
        const period = periods.findLast(({start}) => start.getTime() <= nuke.createdAt) ?? periods[0];
        period?.nukes.push(nuke);
    }
    return periods;
}

function formatDay(date: Date, prefix: string) {
    return prefix + date.toLocaleDateString(undefined, {month: "short", day: "numeric"});
}

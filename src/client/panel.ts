import {navigateTo} from "@devvit/web/client";

import "./base.css";
import "./panel.css";
import type {AuthorCount, Breakdown, NukeDetail, NukeSummary, PostCount, ScanDetail, ScanSummary} from "../shared/api.js";
import type {ControlPanelValues} from "../server/types.js";
import * as api from "./api.js";
import {buildSeries, groupByPeriod} from "./chart.js";
import type {Counted, Period, Series, Split} from "./chart.js";
import {h} from "./dom.js";
import {buildFilters, describeFilters, fillFilters, readFilters} from "./filters.js";
import {formatDate, joinList, pluralize} from "./format.js";
import * as journey from "./journey.js";
import {describeActions, nukedCount, runToEnd, total} from "./runs.js";
import {filterByText} from "./search.js";

type View =
    | {type: "analytics" | "new"}
    | {type: "edit" | "nuke" | "scan"; id: string};

const LIST_LENGTH = 10;
/** How many more entries of a list each press of its button shows. */
const MORE_LENGTH = 100;
/** How long the animation in the CSS takes. */
const WHEEL_TURN_IN_MILLISECONDS = 1000;
const ANALYTICS_PERIODS = [
    {days: 30, label: "Last 30 days"},
    {days: 90, label: "Last 90 days"},
    {days: 0, label: "All time"},
];
const FUTURE = {Remove: "remove", Approve: "re-approve", IgnoreReports: "ignore reports on"};
const PAST = {Remove: "removed", Approve: "re-approved", IgnoreReports: "ignored reports on"};

const app = document.getElementById("app")!;
const nav = h("nav", {"aria-label": "Scans and nukes"});
const article = h("article", {});
/** The scans and nukes this panel is working on. */
const running = new Map<string, AbortController>();
const errors = new Map<string, string>();

let scans: ScanSummary[] = [];
let nukes: NukeSummary[] = [];
let nukeCount = 0;
let view: View = {type: "new"};
let analyticsDays = 30;
let chartSplit: Split = "type";
let chartCounted: Counted = "all";
/** The names in the chart's key that were clicked to leave them out of it. */
const hiddenSeries = new Set<string>();
/** Counts what was opened, so that a response that arrives after something else was opened is ignored. */
let openCount = 0;

// Navigation

function renderNav() {
    const isCurrent = (type: View["type"], id?: string) => (
        view.type === type && (!("id" in view) || view.id === id) ? "true" : undefined
    );
    const isScanCurrent = (id: string) => isCurrent("scan", id) ?? isCurrent("edit", id);
    nav.replaceChildren(...[
        h("p", {class: "brand"}, h("span", {class: "icon"}), "Modqueue Nuke"),
        h("button", {class: "page", "aria-current": isCurrent("new"), onclick: () => open({type: "new"})}, "New scan"),
        h("button", {class: "page", "aria-current": isCurrent("analytics"), onclick: () => open({type: "analytics"})},
            "Analytics"),
        h("h2", {}, "Scans"),
        ...(scans.length > 0
            ? scans.map((scan) => h("button",
                {"aria-current": isScanCurrent(scan.id), onclick: () => open({type: "scan", id: scan.id})},
                h("span", {class: "run-line"}, h("span", {}, getTitle(scan)), h("span", {class: "count"}, scan.itemCount.toLocaleString())),
                h("span", {class: "muted"}, describeScanState(scan)),
                scan.finishedAt ? share(scan.itemCount, scan.checkedCount) : undefined,
            ))
            : [h("p", {class: "muted"}, "No scans to nuke.")]),
        h("h2", {}, "Nuke history"),
        ...(nukes.length > 0
            ? nukes.map((nuke) => h("button",
                {"aria-current": isCurrent("nuke", nuke.id), onclick: () => open({type: "nuke", id: nuke.id})},
                h("span", {class: "run-line"}, h("span", {}, getTitle(nuke)), h("span", {class: "count"}, nukedCount(nuke).toLocaleString())),
                h("span", {class: "muted"}, describeNukeState(nuke)),
            ))
            : [h("p", {class: "muted"}, "Nothing has been nuked yet.")]),
        nukes.length < nukeCount ? h("button", {class: "more", onclick: loadOlderNukes}, "Show older nukes") : undefined,
    ].filter((child) => child !== undefined));
}

function getTitle({name, createdAt}: NukeSummary | ScanSummary) {
    return name || formatDate(createdAt);
}

function describeScanState(scan: ScanSummary) {
    if (!scan.finishedAt) {
        return running.has(scan.id) ? "Scanning" : "Not finished";
    }
    return scan.saved ? `Saved by u/${scan.createdBy}` : "Not saved";
}

function describeNukeState(nuke: NukeSummary) {
    if (!nuke.finishedAt) {
        return running.has(nuke.id) ? "Nuking" : "Not finished";
    }
    return nuke.name ? `u/${nuke.createdBy}, ${formatDate(nuke.createdAt)}` : `u/${nuke.createdBy}`;
}

function share(count: number, whole: number) {
    const bar = h("span", {});
    bar.style.width = `${whole > 0 ? count / whole * 100 : 0}%`;
    return h("span", {class: "share"}, bar);
}

function buildWheel() {
    const wheel = h("span", {class: "wheel"});
    // The view is built again after every step, so this continues the turn instead of starting over.
    wheel.style.animationDelay = `${-performance.now() % WHEEL_TURN_IN_MILLISECONDS}ms`;
    return wheel;
}

function open(next: View) {
    view = next;
    app.dataset.view = "item";
    window.scrollTo(0, 0);
    renderNav();
    void renderView();
}

async function loadOlderNukes() {
    const older = await api.getRuns(nukes.length);
    nukes.push(...older.nukes.filter(({id}) => !nukes.some((nuke) => nuke.id === id)));
    renderNav();
}

async function refresh() {
    ({scans, nukes, nukeCount} = await api.getRuns());
    renderNav();
}

// Views

async function renderView() {
    openCount += 1;
    const opened = openCount;
    const show = (...children: (Node | undefined)[]) => {
        if (opened === openCount) {
            article.replaceChildren(
                h("button", {class: "back", onclick: () => {
                    app.dataset.view = "list";
                }}, "Back to the list"),
                ...children.filter((child) => child !== undefined),
            );
        }
    };
    try {
        switch (view.type) {
            case "new":
                return show(...buildNewScan());
            case "edit": {
                const {id} = view;
                return show(...buildNewScan(scans.find((other) => other.id === id)));
            }
            case "analytics":
                return show(...await buildAnalytics());
            case "scan": {
                const {id} = view;
                const scan = scans.find((other) => other.id === id);
                return show(...(scan && !scan.finishedAt ? buildUnfinishedScan(scan) : buildScan(await api.getScan(id))));
            }
            case "nuke": {
                const {id} = view;
                const nuke = nukes.find((other) => other.id === id);
                return show(...(nuke && !nuke.finishedAt ? buildUnfinishedNuke(nuke) : buildNuke(await api.getNuke(id))));
            }
        }
    } catch (err) {
        show(h("p", {class: "error", role: "alert"}, getMessage(err)));
    }
}

/** Builds the filters for a new scan, starting with the ones of the given scan if there is one. */
function buildNewScan(edited?: ScanSummary) {
    const filters = buildFilters();
    if (edited) {
        fillFilters(filters, edited.values);
    }
    const error = h("p", {class: "error", role: "alert"});
    const submit = h("button", {class: "strong", type: "submit"}, edited ? "Scan again" : "Scan the modqueue");
    const onsubmit = async (event: SubmitEvent) => {
        event.preventDefault();
        submit.disabled = true;
        error.textContent = "";
        try {
            const scan = await api.createScan(readFilters(filters));
            journey.trackScanStarted(scan.id, edited !== undefined);
            scans.unshift(scan);
            if (edited && !edited.saved) {
                replaceScan(edited.id);
            }
            runScan(scan.id);
            open({type: "scan", id: scan.id});
        } catch (err) {
            error.textContent = getMessage(err);
            submit.disabled = false;
        }
    };
    return [
        h("header", {},
            h("h1", {}, edited ? "Edit filters" : "New scan"),
            h("p", {class: "muted"}, edited
                ? `This scans the modqueue again. ${edited.saved
                    ? "Your saved scan is kept."
                    : "The new scan replaces this one."}`
                : "Only items that match every filter are removed. Nothing changes until you nuke the scan."),
        ),
        h("form", {onsubmit, novalidate: true}, filters, h("div", {class: "submit actions"},
            submit,
            edited
                ? h("button", {type: "button", onclick: () => open({type: "scan", id: edited.id})}, "Cancel")
                : undefined,
            error,
        )),
    ];
}

/** Deletes the scan that a new one was made from. If that fails, it's deleted after a day like any unsaved scan. */
function replaceScan(id: string) {
    scans = scans.filter((scan) => scan.id !== id);
    api.deleteScan(id).catch((err: unknown) => console.error("Error while deleting the edited scan", err));
}

function buildUnfinishedScan(scan: ScanSummary) {
    const isRunning = running.has(scan.id);
    return [
        h("header", {}, h("h1", {}, isRunning ? "Scanning the modqueue" : "This scan isn't finished")),
        buildFigure(scan.checkedCount, `${scan.checkedCount === 1 ? "item" : "items"} checked so far, and ${
            scan.itemCount.toLocaleString()} match`),
        isRunning ? buildWheel() : undefined,
        h("p", {class: "muted"}, isRunning
            ? "Keep the panel open until it's done. If you close it, the scan waits here for you to continue it."
            : "It continues from where it stopped."),
        buildError(scan.id),
        h("div", {class: "actions"},
            isRunning
                ? h("button", {onclick: () => running.get(scan.id)?.abort()}, "Stop")
                : h("button", {class: "strong", onclick: () => runScan(scan.id)}, "Continue scan"),
            ...(isRunning ? [] : [buildEditButton(scan), buildDeleteButton(scan)]),
        ),
    ];
}

function buildScan(scan: ScanDetail) {
    return [
        buildHeader(scan, "Scan", `Scanned by u/${scan.createdBy}, ${formatDate(scan.createdAt)}`),
        buildFigure(scan.itemCount, `of ${pluralize(scan.checkedCount, "item")} in the modqueue ${
            scan.itemCount === 1 ? "matches" : "match"}`),
        scan.itemCount > 0
            ? h("p", {class: "lead"}, `Nuking this scan will ${describeActions(scan.matched, FUTURE)}.`)
            : undefined,
        buildError(scan.id),
        buildScanActions(scan),
        ...(scan.itemCount > 0 ? [buildBreakdown(scan, "Authors", "Posts with the most matching comments")] : []),
        buildFilterList(scan.values),
    ];
}

function buildScanActions(scan: ScanSummary) {
    const actions = h("div", {class: "actions"});
    const error = h("p", {class: "error", role: "alert"});
    const attempt = async (task: () => Promise<void>) => {
        error.textContent = "";
        const buttons = actions.querySelectorAll("button");
        buttons.forEach((button) => {
            button.disabled = true;
        });
        try {
            await task();
        } catch (err) {
            error.textContent = getMessage(err);
            buttons.forEach((button) => {
                button.disabled = false;
            });
        }
    };
    const nuke = () => attempt(async () => {
        const started = await api.startNuke(scan.id);
        journey.trackNukeStarted(scan.id, started.id);
        scans = scans.filter(({id}) => id !== scan.id);
        nukes = [started, ...nukes.filter(({id}) => id !== started.id)];
        nukeCount += 1;
        runNuke(started.id);
        open({type: "nuke", id: started.id});
    });
    const save = (name: string) => attempt(async () => {
        replace(scans, await api.saveScan(scan.id, name));
        if (!scan.saved) {
            journey.trackScanSaved(scan.id);
        }
        open({type: "scan", id: scan.id});
    });

    const showConfirm = () => {
        const cancel = h("button", {onclick: showActions}, "Cancel");
        actions.classList.add("confirm");
        actions.replaceChildren(
            h("p", {}, `This will ${describeActions(scan.matched, FUTURE)}. This is irreversible unless you manually approve each removed item!`),
            h("button", {class: "danger", onclick: nuke}, `Nuke ${pluralize(scan.itemCount, "item")}`),
            cancel,
        );
        cancel.focus();
    };
    const showActions = () => {
        const name = h("input", {
            type: "text", maxlength: 80, value: scan.name, placeholder: "Name (optional)", "aria-label": "Scan name",
        });
        actions.classList.remove("confirm");
        actions.replaceChildren(
            ...(scan.itemCount > 0 ? [
                h("button", {class: "danger", onclick: showConfirm}, `Nuke ${pluralize(scan.itemCount, "item")}`),
                name,
                h("button", {onclick: () => save(name.value)}, scan.saved ? "Rename" : "Save for later"),
            ] : []),
            buildEditButton(scan),
            buildDeleteButton(scan),
        );
    };
    showActions();
    const note = scan.itemCount === 0 || scan.saved
        ? "Items that a moderator approves before the nuke are skipped."
        : "A scan that isn't saved is deleted after a day.";
    return h("div", {class: "section"}, actions, h("p", {class: "muted help"}, scan.itemCount > 0 ? note : ""), error);
}

function buildEditButton({id}: ScanSummary) {
    return h("button", {onclick: () => open({type: "edit", id})}, "Edit filters");
}

function buildDeleteButton(scan: ScanSummary) {
    const button = h("button", {onclick: async () => {
        button.disabled = true;
        try {
            await api.deleteScan(scan.id);
            journey.trackScanDeleted(scan.id);
            scans = scans.filter(({id}) => id !== scan.id);
            open({type: "new"});
        } catch (err) {
            errors.set(scan.id, getMessage(err));
            void renderView();
        }
    }}, "Delete scan");
    return button;
}

function buildUnfinishedNuke(nuke: NukeSummary) {
    const isRunning = running.has(nuke.id);
    return [
        h("header", {}, h("h1", {}, isRunning
            ? `Nuking ${pluralize(nuke.itemCount, "item")}`
            : "This nuke isn't finished")),
        isRunning ? buildWheel() : undefined,
        // How many are done is only known after each batch, so a small nuke would show 0 until it's finished.
        isRunning && nuke.handledCount === 0
            ? undefined
            : buildFigure(nuke.handledCount, `of ${pluralize(nuke.itemCount, "item")} done`),
        h("p", {class: "muted"}, isRunning
            ? "Keep the panel open until it's done. If you close it, the nuke waits here for you to continue it."
            : "It continues from where it stopped."),
        buildError(nuke.id),
        h("div", {class: "actions"}, isRunning
            ? h("button", {onclick: () => running.get(nuke.id)?.abort()}, "Stop")
            : h("button", {class: "danger", onclick: () => runNuke(nuke.id)}, "Continue nuke")),
    ];
}

function buildNuke(nuke: NukeDetail) {
    const failedCount = Object.values(nuke.results).reduce((sum, result) => sum + result.failedCount, 0);
    const actions = describeActions(nuke.results, PAST);
    return [
        buildHeader(nuke, "Nuke", `Nuked by u/${nuke.createdBy}, ${formatDate(nuke.createdAt)}`),
        buildFigure(nukedCount(nuke), `of ${pluralize(nuke.checkedCount, "checked item")} nuked`),
        actions ? h("p", {class: "lead"}, `${actions[0]!.toUpperCase()}${actions.slice(1)}.`) : undefined,
        nuke.skippedCount > 0
            ? h("p", {}, `Skipped ${pluralize(nuke.skippedCount, "item")} that a moderator handled after the scan.`)
            : undefined,
        failedCount > 0
            ? h("p", {class: "error"}, `${pluralize(failedCount, "action")} failed. Scan again to find what's left.`)
            : undefined,
        total(nuke.results.Remove) > 0
            ? buildBreakdown(nuke, "Authors of removed items", "Posts with the most removed comments")
            : undefined,
        buildFilterList(nuke.values),
    ];
}

async function buildAnalytics() {
    const days = analyticsDays;
    const analytics = await api.getAnalytics(days);
    const finished = analytics.nukes.filter(({handledCount}) => handledCount > 0);
    const removedCount = finished.reduce((sum, {results}) => sum + total(results.Remove), 0);
    const moderators = new Map<string, number>();
    for (const {createdBy, results} of finished) {
        moderators.set(createdBy, (moderators.get(createdBy) ?? 0) + total(results.Remove));
    }

    const period = h("select", {"aria-label": "Period", onchange: () => {
        analyticsDays = Number(period.value);
        void renderView();
    }}, ...ANALYTICS_PERIODS.map(({days: value, label}) => h("option", {value, selected: value === days}, label)));
    return [
        h("header", {}, h("h1", {}, "Analytics")),
        h("div", {class: "field"}, period),
        finished.length > 0
            ? buildFigure(removedCount, `${removedCount === 1 ? "item" : "items"} removed by ${
                pluralize(finished.length, "nuke")}`)
            : h("p", {class: "lead"}, "Nothing was nuked in this period."),
        ...(removedCount > 0 ? [
            buildChart(finished, days),
            buildBreakdown(analytics, "Most removed authors", "Posts with the most removed comments"),
            buildList("Removed by moderator", [...moderators]
                .map(([name, count]) => ({name, count}))
                .sort((a, b) => b.count - a.count), getAuthorText, buildAuthorLink),
        ] : []),
    ];
}

function buildChart(finished: NukeSummary[], days: number) {
    const periods = groupByPeriod(finished, days);
    const section = h("div", {class: "section"});
    const render = () => {
        const series = buildSeries(periods, chartSplit, chartCounted);
        section.replaceChildren(
            h("h2", {}, "Items removed"),
            h("div", {class: "toggles"},
                buildToggle("Split by", [["type", "Combined"], ["moderator", "By mod"]], chartSplit, (split) => {
                    chartSplit = split;
                    render();
                }),
                chartSplit === "moderator"
                    ? buildToggle("Count", [["all", "All"], ["comments", "Comments"], ["posts", "Posts"]],
                        chartCounted, (counted) => {
                            chartCounted = counted;
                            render();
                        })
                    : undefined,
            ),
            ...buildBars(periods, series, (name) => {
                if (!hiddenSeries.delete(name)) {
                    hiddenSeries.add(name);
                }
                render();
                // The button was just replaced, which would otherwise lose the keyboard's place.
                [...section.querySelectorAll<HTMLElement>(".legend button")]
                    .find(({dataset}) => dataset.name === name)?.focus();
            }),
        );
    };
    render();
    return section;
}

/** Builds buttons of which one is pressed at a time. */
function buildToggle<T extends string>(
    label: string,
    options: [T, string][],
    selected: T,
    onSelect: (value: T) => void,
) {
    const group = h("div", {class: "toggle", role: "group", "aria-label": label});
    group.append(...options.map(([value, text]) => h("button", {
        "aria-pressed": String(value === selected),
        onclick: () => {
            onSelect(value);
            // The buttons were just replaced, which would otherwise lose the keyboard's place.
            article.querySelector<HTMLElement>(`[aria-label="${label}"] [aria-pressed="true"]`)?.focus();
        },
    }, text)));
    return group;
}

/** Builds a part of a bar that's as tall as its share of the count. */
function buildPart(count: number, className: string, ...children: Node[]) {
    const part = h("span", {class: className}, ...children);
    part.style.flexGrow = String(count);
    return part;
}

/** Builds a stacked bar for each period. The legend shows the counts of the one that's pointed at, or the totals. */
function buildBars(periods: Period[], series: Series[], onToggle: (name: string) => void) {
    const visible = series.filter(({name}) => !hiddenSeries.has(name));
    const totals = periods.map((_, index) => visible.reduce((sum, {counts}) => sum + counts[index]!, 0));
    const highest = Math.max(...totals);
    const describe = (index: number) => `${periods[index]!.label}: ${totals[index]!.toLocaleString()} removed`;
    // Anyone without removals of the kind that's counted would only take up space.
    const shown = series.filter(({total: seriesTotal}) => seriesTotal > 0);

    const caption = h("p", {class: "muted"});
    const values = shown.map(() => h("span", {class: "values"}));
    const show = (index?: number) => {
        caption.textContent = index === undefined
            ? `${totals.reduce((sum, count) => sum + count, 0).toLocaleString()} removed in total`
            : describe(index);
        shown.forEach(({counts, postCounts, slot}, place) => {
            const pick = (from: number[]) => index === undefined
                ? from.reduce((sum, count) => sum + count, 0)
                : from[index]!;
            const count = pick(counts);
            const postCount = postCounts && pick(postCounts);
            values[place]!.replaceChildren(
                h("span", {class: "count"}, count.toLocaleString()),
                ...(postCount === undefined ? [] : [
                    h("span", {}, h("span", {class: `swatch slot-${slot}`}), pluralize(count - postCount, "comment")),
                    h("span", {}, h("span", {class: `swatch slot-${slot} posts`}), pluralize(postCount, "post")),
                ]),
            );
        });
    };
    show();

    const reset = () => show();
    return [
        caption,
        h("div", {class: "chart", onmouseleave: reset, onfocusout: reset}, ...periods.map((_, index) => {
            const bar = h("span", {}, ...visible.filter(({counts}) => counts[index]! > 0).map((entry) => {
                const count = entry.counts[index]!;
                const postCount = entry.postCounts?.[index] ?? 0;
                return buildPart(count, "",
                    buildPart(count - postCount, `slot-${entry.slot}`),
                    buildPart(postCount, `slot-${entry.slot} posts`),
                );
            }));
            bar.style.height = `${highest > 0 ? totals[index]! / highest * 100 : 0}%`;
            const details = visible.filter(({counts}) => counts[index]! > 0)
                .map(({name, counts, postCounts}) => `${name} ${counts[index]!.toLocaleString()}${
                    postCounts ? ` (${pluralize(postCounts[index]!, "post")})` : ""
                }`);
            const select = () => show(index);
            return h("span", {
                role: "img", tabindex: 0, "aria-label": [describe(index), ...details].join(", "),
                onmouseenter: select, onfocusin: select, onclick: select,
            }, bar);
        })),
        h("div", {class: "axis muted"}, h("span", {}, periods[0]!.label), h("span", {}, periods.at(-1)!.label)),
        h("ul", {class: shown.some(({postCounts}) => postCounts) ? "legend split" : "legend"}, ...shown.map(({name, postCounts, slot}, place) => h("li", {},
            h("button", {
                "aria-pressed": String(!hiddenSeries.has(name)), "data-name": name, onclick: () => onToggle(name),
            },
                postCounts ? undefined : h("span", {class: `swatch slot-${slot}`}),
                h("span", {class: "name"}, name),
                values[place]!,
            ),
        ))),
    ];
}

// Parts of a view

function buildHeader(run: NukeSummary | ScanSummary, kind: string, details: string) {
    return h("header", {},
        h("h1", {}, run.name || `${kind} from ${formatDate(run.createdAt)}`),
        h("p", {class: "muted"}, details),
    );
}

/** The number a view is about, and what it counts. */
function buildFigure(count: number, description: string) {
    return h("p", {class: "figure", role: "status"}, h("strong", {}, count.toLocaleString()), ` ${description}`);
}

function buildError(id: string) {
    const error = errors.get(id);
    return error === undefined ? undefined : h("p", {class: "error", role: "alert"}, error);
}

function buildBreakdown({authors, posts}: Breakdown, authorsTitle: string, postsTitle: string) {
    return h("div", {class: "lists"},
        buildList(authorsTitle, authors, getAuthorText, buildAuthorLink),
        posts.length > 0
            ? buildList(postsTitle, posts, getPostSearchText, (post) => (
                buildLink(getPostText(post), `/comments/${post.id.replace("t3_", "")}/`)
            ))
            : undefined,
    );
}

function getAuthorText({name}: AuthorCount) {
    return name === "[deleted]" ? name : `u/${name}`;
}

/** Posts are also found by their ID. */
function getPostSearchText(post: PostCount) {
    return `${getPostText(post)}\n${post.id}`;
}

function getPostText({id, title}: PostCount) {
    return title ?? `Post ${id.replace("t3_", "")}`;
}

function buildAuthorLink(author: AuthorCount) {
    const {name} = author;
    const text = getAuthorText(author);
    return name === "[deleted]" ? h("span", {}, text) : buildLink(text, `/user/${encodeURIComponent(name)}/`);
}

/** Builds a list of counts, with a search box if there are more entries than are shown at first. */
function buildList<T extends {count: number}>(
    title: string,
    entries: T[],
    getText: (entry: T) => string,
    buildName: (entry: T) => Node,
) {
    const list = h("ol", {});
    const status = h("p", {class: "muted", role: "status"});
    const showMore = h("button", {onclick: () => {
        addEntries(MORE_LENGTH);
    }});
    let found = entries;
    const addEntries = (count: number) => {
        const shownCount = list.childElementCount;
        list.append(...found.slice(shownCount, shownCount + count).map((entry) => h("li", {},
            buildName(entry),
            h("span", {class: "count"}, entry.count.toLocaleString()),
            share(entry.count, entries[0]!.count),
        )));
        const hiddenCount = found.length - list.childElementCount;
        showMore.hidden = hiddenCount === 0;
        showMore.textContent = `Show ${Math.min(hiddenCount, MORE_LENGTH).toLocaleString()} more`;
    };
    const search = h("input", {type: "search", "aria-label": `Search ${title}`, placeholder: "Search", oninput: () => {
        found = filterByText(entries, search.value, getText);
        list.replaceChildren();
        addEntries(LIST_LENGTH);
        showCount();
    }});
    const showCount = () => {
        status.textContent = found.length === entries.length
            ? `${entries.length.toLocaleString()} in total`
            : `${found.length.toLocaleString()} of ${entries.length.toLocaleString()} found`;
    };
    addEntries(LIST_LENGTH);
    showCount();
    return h("section", {class: "list"},
        h("h2", {}, title), ...(entries.length > LIST_LENGTH ? [search, status] : []), list, showMore);
}

function buildLink(text: string, path: string) {
    const url = `https://www.reddit.com${path}`;
    return h("a", {href: url, onclick: (event) => {
        event.preventDefault();
        navigateTo(url);
    }}, text);
}

function buildFilterList(values: ControlPanelValues) {
    return h("section", {class: "section"},
        h("h2", {}, "Filters"),
        h("dl", {}, ...describeFilters(values).flatMap(([label, value]) => [h("dt", {}, label), h("dd", {}, value)])),
    );
}

// Running scans and nukes

function runScan(id: string) {
    void run("scan", id, () => api.continueScan(id), (scan) => {
        replace(scans, scan);
        if (scan.finishedAt) {
            journey.trackScanFinished(id);
        }
    });
}

function runNuke(id: string) {
    void run("nuke", id, () => api.continueNuke(id), (nuke) => {
        replace(nukes, nuke);
        if (nuke.finishedAt) {
            journey.trackNukeFinished(id);
        }
    });
}

async function run<T extends NukeSummary | ScanSummary>(
    type: "nuke" | "scan",
    id: string,
    continueRun: () => Promise<T>,
    onProgress: (run: T) => void,
) {
    if (running.has(id)) {
        return;
    }
    const update = () => {
        renderNav();
        if (view.type === type && "id" in view && view.id === id) {
            void renderView();
        }
    };
    const controller = new AbortController();
    running.set(id, controller);
    errors.delete(id);
    controller.signal.addEventListener("abort", () => {
        running.delete(id);
        update();
    });
    update();
    try {
        await runToEnd(continueRun, (progress) => {
            onProgress(progress);
            if (!progress.finishedAt) {
                update();
            }
        }, controller.signal);
    } catch (err) {
        errors.set(id, getMessage(err));
    }
    // After a stop, the same one may already be running again.
    if (running.get(id) === controller) {
        running.delete(id);
    }
    update();
}

function replace<T extends {id: string}>(list: T[], item: T) {
    const index = list.findIndex(({id}) => id === item.id);
    if (index >= 0) {
        list[index] = item;
    }
}

function getMessage(err: unknown) {
    return err instanceof Error ? err.message : String(err);
}

app.dataset.view = "list";
app.append(nav, article);
try {
    await refresh();
    await renderView();
    journey.trackReady();
} catch (err) {
    app.replaceChildren(h("article", {}, h("p", {class: "error"}, getMessage(err))));
}

import {requestExpandedMode} from "@devvit/web/client";

import "./base.css";
import "./inline.css";
import type {Runs} from "../shared/api.js";
import {getRuns} from "./api.js";
import {h} from "./dom.js";
import {formatDate, pluralize} from "./format.js";
import {nukedCount} from "./runs.js";

const app = document.getElementById("app")!;

function describeRuns({scans, nukes: [lastNuke]}: Runs) {
    const waiting = scans.filter(({finishedAt, itemCount, saved}) => saved && finishedAt && itemCount > 0);
    return [
        lastNuke
            ? `Last nuke: ${pluralize(nukedCount(lastNuke), "item")} by u/${lastNuke.createdBy}, ${
                formatDate(lastNuke.createdAt)}.`
            : "Nothing has been nuked yet.",
        ...(waiting.length > 0 ? [`${pluralize(waiting.length, "saved scan")} waiting to be nuked.`] : []),
    ];
}

async function load() {
    try {
        const lines = describeRuns(await getRuns());
        app.replaceChildren(
            h("h1", {class: "brand"}, h("span", {class: "icon"}), "Modqueue Nuke"),
            h("div", {class: "muted"}, ...lines.map((line) => h("p", {}, line))),
            h("button", {class: "strong", onclick: (event) => requestExpandedMode(event, "panel")}, "Open panel"),
        );
    } catch (err) {
        app.replaceChildren(h("p", {}, err instanceof Error ? err.message : String(err)));
    }
}

// The panel changes what's shown here, and this page gets the focus back when it's closed.
window.addEventListener("focus", () => void load());
void load();

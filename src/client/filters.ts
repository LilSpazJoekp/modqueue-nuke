import type {Form, FormField} from "@devvit/web/shared";

import {controlPanelForm} from "../server/services/forms.js";
import type {ControlPanelValues} from "../server/types.js";
import {h} from "./dom.js";

type Values = Record<string, unknown>;

/**
 * Builds the filters from the same form that "Nuke Modqueue" shows, so a filter added there is added here too.
 */
export function buildFilters(form: Form = controlPanelForm) {
    const container = h("div", {class: "filters", onchange: ({target}: Event) => {
        if (target instanceof HTMLInputElement) {
            syncApprovalFilters(container, target);
        }
    }}, ...form.fields.map((field) => buildField(field, true)));
    return container;
}

/** Fills in the filters with the values of an earlier scan. */
export function fillFilters(container: HTMLElement, values: ControlPanelValues) {
    for (const input of getInputs(container)) {
        const value = (values as Values)[input.name];
        if (input.type === "checkbox") {
            (input as HTMLInputElement).checked = value === true;
        } else if (value !== undefined) {
            input.value = String(Array.isArray(value) ? value[0] : value);
        }
    }
    // Older scans and ones from the form can have choices that contradict each other.
    for (const name of ["reapprovePreviouslyApproved", "ignoreReportsPreviouslyApproved"] as const) {
        if (values[name]) {
            syncApprovalFilters(container, container.querySelector(`[name="${name}"]`)!);
        }
    }
}

/**
 * Keeps the choices for previously approved items from contradicting each other. They can be ignored or approved again,
 * but not both, and ignoring their reports always ignores them too.
 */
function syncApprovalFilters(container: HTMLElement, changed: HTMLInputElement) {
    const find = (name: string) => container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    const ignore = find("ignorePreviouslyApproved");
    const reapprove = find("reapprovePreviouslyApproved");
    const ignoreReports = find("ignoreReportsPreviouslyApproved");
    if (changed === ignoreReports) {
        for (const input of [ignore, reapprove]) {
            if (ignoreReports.checked) {
                input.dataset.before = String(input.checked);
                input.checked = input === ignore;
            } else {
                input.checked = input.dataset.before === "true";
            }
            input.disabled = ignoreReports.checked;
        }
    } else if (changed.checked && changed === ignore) {
        reapprove.checked = false;
    } else if (changed.checked && changed === reapprove) {
        ignore.checked = false;
    }
}

/** Reads the filters in the shape the form submits them. Fields left blank are omitted. */
export function readFilters(container: HTMLElement): ControlPanelValues {
    const values: Values = {};
    for (const input of getInputs(container)) {
        if (input instanceof HTMLSelectElement) {
            values[input.name] = [input.value];
        } else if (input.type === "checkbox") {
            values[input.name] = (input as HTMLInputElement).checked;
        } else if (input.value !== "") {
            values[input.name] = input.type === "number" ? Number(input.value) : input.value;
        }
    }
    return values as ControlPanelValues;
}

function getInputs(container: HTMLElement) {
    return container.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[name]");
}

/** Lists the filters that were turned on, as they're labeled in the form. */
export function describeFilters(values: ControlPanelValues, form: Form = controlPanelForm): [string, string][] {
    const all = values as Values;
    return form.fields.flatMap((field) => describeField(field, all));
}

function describeField(field: FormField, values: Values): [string, string][] {
    if (field.type === "group") {
        // A group's number only counts when its checkbox is on.
        const toggle = field.fields.find(({type}) => type === "boolean");
        const number = field.fields.find(({type}) => type === "number");
        if (toggle && number && "name" in toggle && "name" in number) {
            return values[toggle.name] ? [[getLabel(number), String(values[number.name] ?? "not set")]] : [];
        }
        // The other checkboxes in a group only change how its text is used.
        const text = field.fields.find(({type}) => type === "paragraph");
        if (text && "name" in text && !values[text.name]) {
            return [];
        }
        return field.fields.flatMap((child) => describeField(child, values));
    }
    if (!("name" in field)) {
        return [];
    }
    const value = values[field.name];
    if (field.type === "select") {
        const selected = Array.isArray(value) ? value[0] : value;
        return [[getLabel(field), field.options.find((option) => option.value === selected)?.label ?? "All"]];
    }
    return value ? [[getLabel(field), value === true ? "On" : String(value)]] : [];
}

function getLabel(field: FormField) {
    return (field.label ?? "").replace(/\?$/, "");
}

function buildField(field: FormField, showHelp: boolean): HTMLElement {
    if (field.type === "group") {
        const isNested = field.fields.some(({type}) => type === "group");
        return h("fieldset", {class: isNested ? "filters" : "filter-group"},
            h("legend", {}, field.label),
            field.helpText && !isNested ? h("p", {class: "muted help"}, field.helpText) : undefined,
            ...field.fields.map((child) => buildField(child, isNested)),
        );
    }
    if (!("name" in field)) {
        throw new Error("Unsupported filter");
    }
    const id = `filter-${field.name}`;
    const help = showHelp && field.helpText
        ? h("p", {class: "muted help", id: `${id}-help`}, field.helpText)
        : undefined;
    const props = {id, name: field.name, "aria-describedby": help ? `${id}-help` : undefined};
    const label = h("label", {for: id}, field.label);

    switch (field.type) {
        case "boolean":
            return h("div", {class: "check"}, h("input", {...props, type: "checkbox"}), label, help);
        case "number":
            return h("div", {class: "field"}, label, h("input", {...props, type: "number", step: "any"}), help);
        case "paragraph":
            return h("div", {class: "field"}, label, h("textarea", {...props, rows: 3, placeholder: " "}), help);
        case "select":
            return h("div", {class: "field"}, label, h("select", props, ...field.options.map(
                (option) => h("option", {value: option.value}, option.label),
            )), help);
        default:
            throw new Error(`Unsupported filter: ${field.type}`);
    }
}

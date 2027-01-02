import type {ControlPanelValues} from "../types.js";

/** Returns what's wrong if items are supposed to be both left alone and approved again, or undefined if they aren't. */
export function getApprovalError(values: ControlPanelValues): string | undefined {
    return values.ignorePreviouslyApproved && values.reapprovePreviouslyApproved
        ? "Choose either 'Ignore Previously Approved Items' or 'Re-Approve Previously Approved Items', not both."
        : undefined;
}

/** Returns what's wrong with the scan's values, or undefined if it can run. */
export function getValuesError(values: ControlPanelValues): string | undefined {
    if (!["all", "comment", "post"].includes(values.itemType?.[0] ?? "")) {
        return "Select a type of item to scan.";
    }
    if (values.useRegex && !isRegex(values.keywords)) {
        return "The title and body filter isn't a valid regular expression.";
    }
    if (values.reportUseRegex && !isRegex(values.reportKeywords)) {
        return "The report reason filter isn't a valid regular expression.";
    }
    return getApprovalError(values);
}

function isRegex(pattern = "") {
    try {
        new RegExp(pattern, "i");
        return true;
    } catch {
        return false;
    }
}

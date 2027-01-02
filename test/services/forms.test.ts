import type {FormField} from "@devvit/web/shared";
import {describe, expect, it} from "vitest";

import {confirmNukeForm, controlPanelForm} from "../../src/server/services/forms.js";

function getFieldNames(fields: readonly FormField[]): string[] {
    return fields.flatMap((field) => field.type === "group" ? getFieldNames(field.fields) : [field.name]);
}

describe("forms", () => {
    it("asks for every value the scan uses", () => {
        expect(getFieldNames(controlPanelForm.fields).sort()).toEqual([
            "authors",
            "checkAge",
            "checkReports",
            "checkScore",
            "ignoreModerator",
            "ignorePreviouslyApproved",
            "ignoreReportsPreviouslyApproved",
            "ignoreSticky",
            "ignoreUserReports",
            "ignoreVisible",
            "itemType",
            "keywords",
            "maxScore",
            "minAge",
            "minReports",
            "reapprovePreviouslyApproved",
            "reportKeywords",
            "reportUseRegex",
            "scanLimit",
            "useRegex",
        ]);
    });

    it("offers all, comments, and posts, defaulting to all", () => {
        const itemType = controlPanelForm.fields.find((field) => field.type === "select");

        expect(itemType?.options.map(({value}) => value)).toEqual(["all", "comment", "post"]);
        expect(itemType?.defaultValue).toEqual(["all"]);
    });

    it("describes the nuke to confirm", () => {
        expect(confirmNukeForm("Found 1 item")).toEqual({
            fields: [], title: "Confirm Nuke", acceptLabel: "Nuke!", description: "Found 1 item",
        });
    });
});

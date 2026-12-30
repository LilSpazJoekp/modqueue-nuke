import type { Form } from "@devvit/web/shared";

/** Values submitted by the control panel form. Fields left blank may be omitted. */
export type ControlPanelValues = {
    itemType?: string[];
    checkScore?: boolean;
    maxScore?: number;
    checkAge?: boolean;
    minAge?: number;
    checkReports?: boolean;
    minReports?: number;
    useRegex?: boolean;
    keywords?: string;
    reportUseRegex?: boolean;
    ignoreUserReports?: boolean;
    reportKeywords?: string;
    ignoreSticky?: boolean;
    ignoreModerator?: boolean;
    ignoreVisible?: boolean;
    ignorePreviouslyApproved?: boolean;
    reapprovePreviouslyApproved?: boolean;
    ignoreReportsPreviouslyApproved?: boolean;
    scanLimit?: number;
};

export const controlPanelForm: Form = {
    description: "Configure Nuke Parameters",
    acceptLabel: "Scan Modqueue",
    fields: [
        {
            type: "select",
            name: "itemType",
            label: "Item Type",
            helpText: "Select the type of items you want to nuke",
            required: true,
            defaultValue: ["all"],
            options: [
                {
                    label: "All",
                    value: "all",
                },
                {
                    label: "Comments",
                    value: "comment",
                },
                {
                    label: "Posts",
                    value: "post",
                },
            ],
        },
        {
            type: "group",
            label: "Item Filters",
            helpText: "Configure filters to only nuke items that match certain criteria",
            fields: [
                {
                    type: "group",
                    label: "Score",
                    helpText: "If enabled, only items with a score lower than the specified value will be removed.",
                    fields: [
                        {
                            type: "boolean",
                            name: "checkScore",
                            label: "Check Score?",
                        },
                        {
                            type: "number",
                            name: "maxScore",
                            label: "Maximum Score",
                            required: false,
                            helpText: "Only remove items with a score lower than this value. Ignored if 'Check Score?' is off.",
                        },
                    ],
                },
                {
                    type: "group",
                    label: "Age",
                    helpText: "If enabled, only items older than the specified age (in hours) will be removed.",
                    fields: [
                        {
                            type: "boolean",
                            name: "checkAge",
                            label: "Check Age?",
                        },
                        {
                            type: "number",
                            name: "minAge",
                            label: "Minimum Age",
                            required: false,
                            helpText: "Only nuke items older than this value (in hours). Ignored if 'Check Age?' is off.",
                        },
                    ],
                },
                {
                    type: "group",
                    label: "Reports",
                    helpText: "If enabled, only items with a number of reports higher than the specified value will be removed.",
                    fields: [
                        {
                            type: "boolean",
                            name: "checkReports",
                            label: "Check Reports?",
                        },
                        {
                            type: "number",
                            name: "minReports",
                            label: "Minimum Reports",
                            required: false,
                            helpText: "Only remove items with a number of reports higher than this value. Ignored if 'Check Reports?' is off.",
                        },
                    ],
                },
                {
                    type: "group",
                    label: "Title and Body Keyword/Phrase Filter",
                    helpText: "If specified, only items with the specified keywords/phrases in the item's title or body will be removed.",
                    fields: [
                        {
                            type: "boolean",
                            name: "useRegex",
                            label: "Use Regex?",
                        },
                        {
                            type: "paragraph",
                            name: "keywords",
                            label: "Keywords and/or Phrases",
                            required: false,
                            helpText: "If enabled, only items with the specified keywords and/or phrases in the title or body will be removed. Case-insensitive, one keyword/phrase per line.",
                        },
                    ],
                },
                {
                    type: "group",
                    label: "Report Reason Keyword/Phrase Filter",
                    helpText: "If specified, only items with the specified keywords/phrases in the report reason.",
                    fields: [
                        {
                            type: "boolean",
                            name: "reportUseRegex",
                            label: "Use Regex?",
                        },
                        {
                            type: "boolean",
                            name: "ignoreUserReports",
                            label: "Ignore User Reports?",
                            helpText: "If enabled, only consider moderator reports.",
                        },
                        {
                            type: "paragraph",
                            name: "reportKeywords",
                            label: "Report Keywords and/or Phrases",
                            required: false,
                            helpText: "If enabled, only report reasons with the specified keywords and/or phrases will be removed. Case-insensitive, one keyword/phrase per line.",
                        },
                    ],
                },
                {
                    type: "boolean",
                    name: "ignoreSticky",
                    label: "Ignore Sticky Posts",
                    helpText: "If enabled, sticky posts will be ignored.",
                },
                {
                    type: "boolean",
                    name: "ignoreModerator",
                    label: "Ignore Moderator Items",
                    helpText: "If enabled, items that have been posted by a moderator or distinguished will be ignored.",
                },
                {
                    type: "boolean",
                    name: "ignoreVisible",
                    label: "Ignore Visible Items",
                    helpText: "If enabled, items that are still visible are ignored. (i.e., not filtered by u/AutoModerator or removed by Reddit's spam filters)",
                },
                {
                    type: "boolean",
                    name: "ignorePreviouslyApproved",
                    label: "Ignore Previously Approved Items",
                    helpText: "If enabled, items that have been previously approved by a moderator will be ignored.",
                },
            ],
        },
        {
            type: "boolean",
            name: "reapprovePreviouslyApproved",
            label: "Re-Approve Previously Approved Items",
            helpText: "Implies 'Ignore Previously Approved Items'. If enabled, items that have been previously approved by a moderator will be ignored.",
        },
        {
            type: "boolean",
            name: "ignoreReportsPreviouslyApproved",
            label: "Ignore Reports on Previously Approved Items",
            helpText: "Implies 'Ignore Previously Approved Items'. If enabled, set 'Ignore Reports' on previously approved items.",
        },
        {
            type: "number",
            name: "scanLimit",
            label: "Modqueue Scan Limit",
            helpText: "The maximum number of items to scan in the modqueue. Default is 0. Set to 0 to scan all items.",
        },
    ],
    title: "Nuke Control Panel",
};

export function confirmNukeForm(description: string): Form {
    return {
        fields: [],
        title: "Confirm Nuke",
        acceptLabel: "Nuke!",
        description,
    };
}

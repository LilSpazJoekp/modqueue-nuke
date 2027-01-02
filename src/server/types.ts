import type {Comment, Post} from "@devvit/web/server";

export type ItemType = "comment" | "post";
export type ItemTypeFilter = ItemType | "all";
export type RedditItem = Comment | Post;
export type RedditItemId = RedditItem["id"];

/** Values submitted by the control panel form. Fields left blank may be omitted. */
export type ControlPanelValues = {
    itemType?: ItemTypeFilter[];
    checkScore?: boolean;
    maxScore?: number;
    checkAge?: boolean;
    minAge?: number;
    checkReports?: boolean;
    minReports?: number;
    authors?: string;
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

/** What a nuke does to an item. */
export type NukeAction = "Remove" | "Approve" | "IgnoreReports";

/** A value for each action a nuke takes. */
export type ByNukeAction<T> = Record<NukeAction, T>;

export type ScanResult = {
    checkedCount: number;
    /** Whether the scan was stopped before it reached the end of the modqueue or the scan limit. */
    stoppedEarly: boolean;
    matches: ByNukeAction<RedditItem[]>;
};

export type ActionResult = {
    commentCount: number;
    failedCount: number;
    postCount: number;
};

export type ItemMatch = {
    /** What a nuke would do to the item. */
    actions: NukeAction[];
    author: string;
    /** When the item was approved as of the scan, in seconds, or 0. */
    approvedAt: number;
    /** The post a comment is on. */
    postId?: Post["id"];
};

/** The items a scan matched, by ID. */
export type Matches = Record<RedditItemId, ItemMatch>;

export type ItemOutcome = {
    done: NukeAction[];
    failed: NukeAction[];
};

/** What a nuke did to each item, by ID. An item it skipped has nothing done or failed. */
export type Outcomes = Record<RedditItemId, ItemOutcome>;

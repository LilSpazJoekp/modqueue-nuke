import type {ActionResult, ByNukeAction, ControlPanelValues} from "../server/types.js";

export type ItemCounts = Pick<ActionResult, "commentCount" | "postCount">;

export type AuthorCount = {
    name: string;
    count: number;
};

/** How many comments on a post were matched or removed. */
export type PostCount = {
    id: string;
    title?: string;
    count: number;
};

/** Who wrote the items, and which posts the comments were on, most first. */
export type Breakdown = {
    authors: AuthorCount[];
    posts: PostCount[];
};

export type ScanSummary = {
    id: string;
    name: string;
    createdAt: number;
    createdBy: string;
    finishedAt?: number;
    /** Scans that aren't saved are deleted after a day. */
    saved: boolean;
    values: ControlPanelValues;
    checkedCount: number;
    /** How many items a nuke would act on. */
    itemCount: number;
    matched: ByNukeAction<ItemCounts>;
};

export type NukeSummary = {
    id: string;
    name: string;
    createdAt: number;
    createdBy: string;
    finishedAt?: number;
    values: ControlPanelValues;
    checkedCount: number;
    itemCount: number;
    handledCount: number;
    /** Items left alone because their approval changed after the scan. */
    skippedCount: number;
    results: ByNukeAction<ActionResult>;
};

export type ScanDetail = ScanSummary & Breakdown;
export type NukeDetail = NukeSummary & Breakdown;

export type Runs = {
    scans: ScanSummary[];
    nukes: NukeSummary[];
    nukeCount: number;
};

export type Analytics = Breakdown & {
    nukes: NukeSummary[];
};

export type ApiError = {
    error: string;
};

export const CONFIRM_NUKE_FORM = "confirmNuke";
export const CONTROL_PANEL_FORM = "controlPanel";
export const DEFAULT_RETRY_LIMIT = 3;
export const REQUIRED_PERMISSIONS = ["all", "posts"];
/** Devvit ends requests after 30 seconds, so a scan stops early enough to respond with what it found. */
export const SCAN_TIME_LIMIT_IN_MILLISECONDS = 25_000;

/** How long a panel request works before it reports its progress. The panel keeps asking until the work is done. */
export const PANEL_STEP_TIME_IN_MILLISECONDS = 3_000;
/** Outlives the longest possible request, so a request that gets cut off can't block the next one for long. */
export const LOCK_TIME_IN_MILLISECONDS = 35_000;
export const NUKE_BATCH_SIZE = 50;
export const UNSAVED_SCAN_LIFETIME_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

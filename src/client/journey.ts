import {telemetry} from "@devvit/analytics/client/reddit";

/**
 * Reports how far moderators get from a scan to a nuke to Devvit Journeys, which only the app's developer sees. Nothing
 * about the moderator, the filters, or the items is included.
 *
 * A journey is one cleanup. Devvit keeps it for up to 30 minutes without an event, even if the panel is closed.
 */

/** The scan or nuke the journey is about. It's unknown after the panel was reopened. */
let currentId: string | undefined;
let lastEvent: Promise<unknown> = Promise.resolve();

/** Sends events in order and in the background, so that they never hold up or break a scan or nuke. */
function send(event: () => Promise<unknown>) {
    lastEvent = lastEvent.then(event).catch((err: unknown) => console.warn("Error while sending a journey event", err));
}

function isCurrent(id: string) {
    return currentId === undefined || currentId === id;
}

export function trackReady() {
    send(() => telemetry.appReady());
}

/** A scan with edited filters is still part of the same cleanup. */
export function trackScanStarted(id: string, isEdited: boolean) {
    if (isEdited) {
        send(() => telemetry.startJourney());
        send(() => telemetry.interaction({action: "filters_edited"}));
    } else {
        // Without this, the new cleanup would be counted as part of one that was abandoned.
        send(() => telemetry.endJourney({complete: false}));
        send(() => telemetry.startJourney());
    }
    currentId = id;
}

export function trackScanFinished(id: string) {
    if (isCurrent(id)) {
        currentId = id;
        send(() => telemetry.progress({progress: 0.5, action: "scan_finished"}));
    }
}

export function trackScanSaved(id: string) {
    if (isCurrent(id)) {
        send(() => telemetry.interaction({action: "scan_saved"}));
    }
}

export function trackScanDeleted(id: string) {
    if (currentId === id) {
        currentId = undefined;
        send(() => telemetry.endJourney({complete: false}));
    }
}

/** Nuking a scan that was saved earlier starts a journey of its own. */
export function trackNukeStarted(scanId: string, nukeId: string) {
    if (!isCurrent(scanId)) {
        send(() => telemetry.endJourney({complete: false}));
    }
    currentId = nukeId;
    send(() => telemetry.progress({progress: 0.75, action: "nuke_started"}));
}

export function trackNukeFinished(id: string) {
    if (isCurrent(id)) {
        currentId = undefined;
        send(() => telemetry.endJourney({complete: true}));
    }
}

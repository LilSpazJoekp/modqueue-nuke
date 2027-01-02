import {context} from "@devvit/web/server";
import type {UiResponse} from "@devvit/web/shared";

import {CONFIRM_NUKE_FORM, SCAN_TIME_LIMIT_IN_MILLISECONDS} from "../constants.js";
import {confirmNukeForm} from "../services/forms.js";
import {toMatches} from "../services/matches.js";
import {buildConfirmMessage} from "../services/messages.js";
import {scanModqueue} from "../services/modqueue.js";
import {canNuke} from "../services/permissions.js";
import {storeScan} from "../services/storedMatches.js";
import type {ControlPanelValues} from "../types.js";
import {toast} from "../utils/responses.js";
import {logDuration} from "../utils/timing.js";
import {getApprovalError} from "../utils/values.js";

const NOT_PERMITTED_MESSAGE =
    "You do not have the necessary permissions to nuke the modqueue! You must have at least 'posts' permissions.";

/** Scans the modqueue and asks the moderator to confirm nuking the items that match. */
export async function handleScanForm(values: ControlPanelValues): Promise<UiResponse> {
    const {subredditName, userId} = context;
    if (!userId) {
        return toast(NOT_PERMITTED_MESSAGE);
    }
    const itemType = values.itemType?.[0];
    if (itemType === undefined) {
        return toast("You must select a type of item to nuke");
    }
    // The form can't turn one of its toggles off when the other is turned on, like the panel does.
    const approvalError = getApprovalError(values);
    if (approvalError) {
        return toast(approvalError);
    }

    const scanStopper = new AbortController();
    const timeLimit = setTimeout(() => scanStopper.abort(), SCAN_TIME_LIMIT_IN_MILLISECONDS);
    try {
        // The scan only reads, so it starts before the permission check finishes. Its result is not used without it.
        const scan = logDuration(
            "Scanning the modqueue",
            () => scanModqueue(subredditName, itemType, values, scanStopper.signal),
        );
        // Keeps a failed scan from going unhandled when the permission check ends first.
        scan.catch(() => {});
        if (!await logDuration("Checking permissions", () => canNuke(userId, subredditName))) {
            return toast(NOT_PERMITTED_MESSAGE);
        }

        const {checkedCount, stoppedEarly, matches} = await scan;
        const checkedMessage = `Checked ${checkedCount} items in the modqueue`
            + (stoppedEarly ? " before running out of time" : "");
        console.log(checkedMessage);
        if (Object.values(matches).every((items) => items.length === 0)) {
            return toast(`${checkedMessage}. No items found to nuke`);
        }

        await storeScan(userId, {checkedCount, matches: toMatches(matches), values});
        return {
            showToast: checkedMessage,
            showForm: {
                name: CONFIRM_NUKE_FORM,
                form: confirmNukeForm(buildConfirmMessage(matches)),
            },
        };
    } catch (err) {
        console.error(err);
        return toast("An error occurred scanning the modqueue");
    } finally {
        clearTimeout(timeLimit);
        scanStopper.abort();
    }
}

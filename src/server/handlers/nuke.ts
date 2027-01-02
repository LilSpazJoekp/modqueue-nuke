import {context} from "@devvit/web/server";
import type {UiResponse} from "@devvit/web/shared";

import {buildResultMessage} from "../services/messages.js";
import {countOutcomes, nukeItems} from "../services/nuke.js";
import {recordFormNuke} from "../services/nukes.js";
import {takeStoredScan} from "../services/storedMatches.js";
import {toast} from "../utils/responses.js";

/** Nukes the items found by the moderator's last scan. */
export async function handleNukeForm(): Promise<UiResponse> {
    const {userId} = context;
    if (!userId) {
        throw new Error("userId is required to nuke items");
    }
    const scan = await takeStoredScan(userId);
    if (!scan) {
        return toast("This scan was already nuked. Scan the modqueue again to nuke more items.");
    }
    const startedAt = Date.now();
    const outcomes = await nukeItems(scan.matches);
    try {
        await recordFormNuke(scan, outcomes, startedAt);
    } catch (err) {
        // The items are already nuked, so the moderator should still hear how it went.
        console.error("Error while adding the nuke to the history", err);
    }
    // A response can only carry one toast, so every outcome is reported in a single message.
    const message = buildResultMessage(countOutcomes(outcomes));
    console.log(message);
    return toast(message);
}

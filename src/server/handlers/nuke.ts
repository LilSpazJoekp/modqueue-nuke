import {context} from "@devvit/web/server";
import type {UiResponse} from "@devvit/web/shared";

import {buildResultMessage} from "../services/messages.js";
import {nukeItems} from "../services/nuke.js";
import {getStoredMatches} from "../services/storedMatches.js";
import {toast} from "../utils/responses.js";

/** Nukes the items found by the moderator's last scan. */
export async function handleNukeForm(): Promise<UiResponse> {
    const {userId} = context;
    if (!userId) {
        throw new Error("userId is required to nuke items");
    }
    const results = await nukeItems(await getStoredMatches(userId));
    // A response can only carry one toast, so every outcome is reported in a single message.
    const message = buildResultMessage(results);
    console.log(message);
    return toast(message);
}

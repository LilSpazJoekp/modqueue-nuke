import type {UiResponse} from "@devvit/web/shared";
import {Hono} from "hono";

import {handleNukeForm} from "../handlers/nuke.js";
import {handleScanForm} from "../handlers/scan.js";
import type {ControlPanelValues} from "../types.js";

export const formsRouter = new Hono();

formsRouter.post(
    "/internal/form/scan-modqueue",
    async (c) => {
        const values = await c.req.json<ControlPanelValues>();
        return c.json<UiResponse>(await handleScanForm(values), 200);
    },
);

formsRouter.post(
    "/internal/form/nuke-items",
    async (c) => c.json<UiResponse>(await handleNukeForm(), 200),
);

import type {UiResponse} from "@devvit/web/shared";
import {Hono} from "hono";

import {CONTROL_PANEL_FORM} from "../constants.js";
import {controlPanelForm} from "../services/forms.js";

export const menuRouter = new Hono();

menuRouter.post(
    "/internal/menu/nuke-modqueue",
    (c) => c.json<UiResponse>({
        showForm: {
            name: CONTROL_PANEL_FORM,
            form: controlPanelForm,
        },
    }, 200),
);

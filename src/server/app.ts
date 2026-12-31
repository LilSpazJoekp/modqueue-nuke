import type {UiResponse} from "@devvit/web/shared";
import {Hono} from "hono";

import {formsRouter} from "./routes/forms.js";
import {menuRouter} from "./routes/menu.js";
import {toast} from "./utils/responses.js";

export function createApp() {
    const app = new Hono();

    app.route("/", menuRouter);
    app.route("/", formsRouter);

    // Respond with a toast so the moderator isn't left without any feedback.
    app.onError((err, c) => {
        console.error(err);
        return c.json<UiResponse>(toast("Something went wrong. Please try again."));
    });

    return app;
}

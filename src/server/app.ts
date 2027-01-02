import type {UiResponse} from "@devvit/web/shared";
import {Hono} from "hono";

import type {ApiError} from "../shared/api.js";
import {apiRouter} from "./routes/api.js";
import {formsRouter} from "./routes/forms.js";
import {menuRouter} from "./routes/menu.js";
import {triggersRouter} from "./routes/triggers.js";
import {toast} from "./utils/responses.js";

export function createApp() {
    const app = new Hono();

    app.route("/", menuRouter);
    app.route("/", formsRouter);
    app.route("/", triggersRouter);
    app.route("/", apiRouter);

    // Respond with a toast so the moderator isn't left without any feedback.
    app.onError((err, c) => {
        console.error(err);
        if (c.req.path.startsWith("/api/")) {
            return c.json<ApiError>({error: "Something went wrong. Please try again."}, 500);
        }
        return c.json<UiResponse>(toast("Something went wrong. Please try again."));
    });

    return app;
}

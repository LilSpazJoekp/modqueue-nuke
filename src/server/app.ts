import type { UiResponse } from "@devvit/web/shared";
import { Hono } from "hono";
import { type ControlPanelValues, controlPanelForm } from "./forms";
import { nukeItems } from "./nuke";
import { scanModqueue } from "./scan";

// These paths must match the endpoints declared in devvit.json.
export const app = new Hono();

app.post("/internal/menu/nuke-modqueue", (c) =>
    c.json<UiResponse>({
        showForm: {
            name: "controlPanel",
            form: controlPanelForm,
        },
    }));

app.post("/internal/form/scan-modqueue", async (c) => {
    const values = await c.req.json<ControlPanelValues>();
    return c.json<UiResponse>(await scanModqueue(values));
});

app.post("/internal/form/nuke-items", async (c) => c.json<UiResponse>(await nukeItems()));

// Respond with a toast so the moderator isn't left without any feedback.
app.onError((error, c) => {
    console.error(error);
    return c.json<UiResponse>({
        showToast: {
            text: "Something went wrong. Please try again.",
            appearance: "neutral",
        },
    });
});

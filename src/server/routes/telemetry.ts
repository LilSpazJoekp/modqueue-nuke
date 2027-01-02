import {telemetry} from "@devvit/analytics/server/reddit";
import {Hono} from "hono";

/**
 * Passes the journey events of the panel on to Devvit. The package's own router only works with Express. The paths are
 * the ones its client sends the events to.
 */
export const telemetryRouter = new Hono().basePath("/api/telemetry/journey");

type Body = Record<string, unknown>;

/** Logs what became of an event, since Devvit drops events without an error, such as the ones of a playtest. */
function logReceipt<T extends {receipt: {message: string}}>(event: string, response: T) {
    console.log(`Journey event '${event}': ${response.receipt.message}`);
    return response;
}

telemetryRouter.post("/app-ready", async (c) => c.json(logReceipt("app ready", await telemetry.appReady())));

telemetryRouter.post("/start", async (c) => c.json(logReceipt("start", await telemetry.startJourney())));

telemetryRouter.post("/progress", async (c) => {
    const {journeyId, progress, action} = await c.req.json<Body>();
    return c.json(logReceipt("progress", await telemetry.journeyProgress({
        journeyId: String(journeyId ?? ""), progress: Number(progress), action: String(action ?? ""),
    })));
});

telemetryRouter.post("/interaction", async (c) => {
    const {journeyId, action} = await c.req.json<Body>();
    return c.json(logReceipt("interaction", await telemetry.journeyInteraction({
        journeyId: String(journeyId ?? ""), action: String(action ?? ""), actionDetails: "",
    })));
});

telemetryRouter.post("/end", async (c) => {
    const {journeyId, complete} = await c.req.json<Body>();
    return c.json(logReceipt("end", await telemetry.endJourney({
        journeyId: String(journeyId ?? ""), complete: complete === true,
    })));
});

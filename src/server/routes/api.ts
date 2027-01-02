import {context} from "@devvit/web/server";
import {Hono} from "hono";
import type {Context} from "hono";

import type {ApiError, Runs} from "../../shared/api.js";
import {LOCKED} from "../services/lock.js";
import {continueNuke, getAnalytics, getNukeDetail, listNukes, startNuke} from "../services/nukes.js";
import {canNuke} from "../services/permissions.js";
import {continueScan, createScan, discardScan, getScanDetail, listScans, saveScan} from "../services/scans.js";
import type {ControlPanelValues} from "../types.js";
import {getValuesError} from "../utils/values.js";
import {telemetryRouter} from "./telemetry.js";

const NUKES_PER_PAGE = 50;
const MAX_NAME_LENGTH = 80;
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export const apiRouter = new Hono();

// The panel post is removed, but that only hides it. This is what keeps everyone else out.
apiRouter.use("/api/*", async (c, next) => {
    const {subredditName, userId} = context;
    if (!userId || !await canNuke(userId, subredditName)) {
        return c.json<ApiError>({error: "You need the 'posts' moderator permission to use Modqueue Nuke."}, 403);
    }
    return next();
});

apiRouter.route("/", telemetryRouter);

apiRouter.get("/api/runs", async (c) => {
    const offset = Math.max(0, Math.trunc(Number(c.req.query("offset")) || 0));
    const [scans, nukes] = await Promise.all([listScans(), listNukes(offset, NUKES_PER_PAGE)]);
    return c.json<Runs>({scans, ...nukes});
});

apiRouter.post("/api/scans", async (c) => {
    const values = await c.req.json<ControlPanelValues>();
    const error = getValuesError(values);
    return error ? c.json<ApiError>({error}, 400) : c.json(await createScan(values));
});

apiRouter.get("/api/scans/:id", async (c) => found(c, await getScanDetail(c.req.param("id"))));

apiRouter.post("/api/scans/:id/continue", async (c) => (
    found(c, await continueScan(c.req.param("id"), context.subredditName))
));

apiRouter.post("/api/scans/:id/save", async (c) => {
    const {name} = await c.req.json<{name?: unknown}>();
    return found(c, await saveScan(c.req.param("id"), String(name ?? "").trim().slice(0, MAX_NAME_LENGTH)));
});

apiRouter.post("/api/scans/:id/delete", async (c) => found(c, await discardScan(c.req.param("id"))));

apiRouter.post("/api/scans/:id/nuke", async (c) => found(c, await startNuke(c.req.param("id"))));

apiRouter.get("/api/nukes/:id", async (c) => found(c, await getNukeDetail(c.req.param("id"))));

apiRouter.post("/api/nukes/:id/continue", async (c) => found(c, await continueNuke(c.req.param("id"))));

apiRouter.get("/api/analytics", async (c) => {
    const days = Number(c.req.query("days"));
    return c.json(await getAnalytics(days > 0 ? Date.now() - days * DAY_IN_MILLISECONDS : 0));
});

function found<T extends object>(c: Context, value: T | typeof LOCKED | undefined) {
    if (value === LOCKED) {
        return c.json<ApiError>({error: "This is still being worked on. Try again in a few seconds."}, 409);
    }
    return value
        ? c.json(value)
        : c.json<ApiError>({error: "This is no longer available. It may have been nuked or deleted."}, 404);
}

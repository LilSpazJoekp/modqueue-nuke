import {beforeEach, describe, expect, it, vi} from "vitest";

const {response, telemetry} = vi.hoisted(() => {
    const response = {receipt: {status: "JOURNEY_RECEIPT_VALID", message: "Success"}};
    const respond = () => vi.fn(async (_request?: object) => response);
    return {response, telemetry: {
        appReady: respond(), startJourney: respond(), journeyProgress: respond(), journeyInteraction: respond(),
        endJourney: respond(),
    }};
});
vi.mock("@devvit/analytics/server/reddit", () => ({telemetry}));
vi.mock("@devvit/web/server", () => ({
    context: {subredditName: "test", userId: "t2_mod"}, reddit: {}, redis: {}, settings: {},
}));
vi.mock("../../src/server/services/permissions.js", () => ({canNuke: vi.fn()}));

import {createApp} from "../../src/server/app.js";
import {canNuke} from "../../src/server/services/permissions.js";

function send(event: string, body?: object) {
    return createApp().request(`/api/telemetry/journey/${event}`, {
        method: "POST", body: body && JSON.stringify(body), headers: {"Content-Type": "application/json"},
    });
}

describe("journey events", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.mocked(canNuke).mockResolvedValue(true);
    });

    it.each([
        {event: "app-ready", method: telemetry.appReady, request: []},
        {event: "start", method: telemetry.startJourney, request: []},
        {
            event: "progress", method: telemetry.journeyProgress,
            request: [{journeyId: "j", progress: 0.5, action: "scan_finished"}],
        },
        {
            event: "interaction", method: telemetry.journeyInteraction,
            request: [{journeyId: "j", action: "scan_saved", actionDetails: ""}],
        },
        {event: "end", method: telemetry.endJourney, request: [{journeyId: "j", complete: true}]},
    ])("passes on $event", async ({event, method, request}) => {
        const result = await send(event, request[0]);

        expect(await result.json()).toEqual(response);
        expect(method.mock.calls).toEqual([request]);
    });

    it("only takes them from moderators who can use the panel", async () => {
        vi.mocked(canNuke).mockResolvedValue(false);

        expect((await send("start")).status).toBe(403);
        expect(telemetry.startJourney).not.toHaveBeenCalled();
    });
});

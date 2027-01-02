import {beforeEach, describe, expect, it, vi} from "vitest";

const sent: unknown[] = [];
const record = (name: string) => vi.fn(async (input?: object) => {
    sent.push(input ? [name, input] : [name]);
});
const telemetry = {
    appReady: record("ready"), startJourney: record("start"), progress: record("progress"),
    interaction: record("interaction"), endJourney: record("end"),
};
vi.mock("@devvit/analytics/client/reddit", () => ({telemetry}));

const ABANDONED = ["end", {complete: false}];
const SCANNED = ["progress", {progress: 0.5, action: "scan_finished"}];
const NUKING = ["progress", {progress: 0.75, action: "nuke_started"}];

/** Loads the module anew, like opening the panel does. */
const openPanel = () => import("../../src/client/journey.js");

describe("journey events", () => {
    beforeEach(() => {
        vi.resetModules();
        sent.length = 0;
    });

    it("reports a cleanup from the scan to the nuke", async () => {
        const journey = await openPanel();
        journey.trackReady();
        journey.trackScanStarted("scan", false);
        journey.trackScanFinished("scan");
        journey.trackNukeStarted("scan", "nuke");
        journey.trackNukeFinished("nuke");

        await vi.waitFor(() => expect(sent).toEqual([
            ["ready"], ABANDONED, ["start"], SCANNED, NUKING, ["end", {complete: true}],
        ]));
    });

    it("keeps the journey when the filters are edited, and ends it when the scan is deleted", async () => {
        const journey = await openPanel();
        journey.trackScanStarted("scan", false);
        journey.trackScanStarted("edited", true);
        journey.trackScanSaved("edited");
        journey.trackScanDeleted("edited");

        await vi.waitFor(() => expect(sent).toEqual([
            ABANDONED, ["start"], ["start"], ["interaction", {action: "filters_edited"}],
            ["interaction", {action: "scan_saved"}], ABANDONED,
        ]));
    });

    it("ignores other scans and nukes", async () => {
        const journey = await openPanel();
        journey.trackScanStarted("scan", false);
        journey.trackScanFinished("other");
        journey.trackScanSaved("other");
        journey.trackScanDeleted("other");
        journey.trackNukeFinished("other");
        journey.trackReady();

        await vi.waitFor(() => expect(sent).toEqual([ABANDONED, ["start"], ["ready"]]));
    });

    it("starts a journey of its own for a scan that was saved earlier", async () => {
        const journey = await openPanel();
        journey.trackScanStarted("scan", false);
        journey.trackNukeStarted("saved", "nuke");

        await vi.waitFor(() => expect(sent).toEqual([ABANDONED, ["start"], ABANDONED, NUKING]));
    });

    it("keeps sending after an event failed", async () => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
        telemetry.appReady.mockRejectedValueOnce(new Error("Offline"));
        const journey = await openPanel();
        journey.trackReady();
        journey.trackScanFinished("scan");

        await vi.waitFor(() => expect(sent).toEqual([SCANNED]));
    });
});

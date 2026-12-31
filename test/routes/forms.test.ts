import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

vi.mock("../../src/server/handlers/nuke.js", () => ({handleNukeForm: vi.fn()}));
vi.mock("../../src/server/handlers/scan.js", () => ({handleScanForm: vi.fn()}));

import {createApp} from "../../src/server/app.js";
import {handleNukeForm} from "../../src/server/handlers/nuke.js";
import {handleScanForm} from "../../src/server/handlers/scan.js";

const errorToast = {
    showToast: {text: "Something went wrong. Please try again.", appearance: "neutral"},
};

function submitForm(name: string, body: string) {
    return createApp().request(`/internal/form/${name}`, {
        method: "POST", body, headers: {"Content-Type": "application/json"},
    });
}

describe("form routes", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => vi.restoreAllMocks());

    it("passes the submitted values to the scan and returns its response", async () => {
        vi.mocked(handleScanForm).mockResolvedValue({showToast: "Scanned"});
        const values = {itemType: ["post"], checkScore: true, maxScore: 5};

        const response = await submitForm("scan-modqueue", JSON.stringify(values));

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({showToast: "Scanned"});
        expect(handleScanForm).toHaveBeenCalledExactlyOnceWith(values);
        expect(handleNukeForm).not.toHaveBeenCalled();
    });

    it("returns the response of the nuke", async () => {
        vi.mocked(handleNukeForm).mockResolvedValue({showToast: "Nuked"});

        const response = await submitForm("nuke-items", "{}");

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({showToast: "Nuked"});
        expect(handleScanForm).not.toHaveBeenCalled();
    });

    it("shows a toast when a handler fails", async () => {
        vi.mocked(handleNukeForm).mockRejectedValue(new Error("redis is down"));

        const response = await submitForm("nuke-items", "{}");

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual(errorToast);
    });

    it("shows a toast for invalid JSON without calling the handler", async () => {
        const response = await submitForm("scan-modqueue", "{");

        await expect(response.json()).resolves.toEqual(errorToast);
        expect(handleScanForm).not.toHaveBeenCalled();
    });
});

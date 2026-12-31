import {describe, expect, it} from "vitest";

import {menuRouter} from "../../src/server/routes/menu.js";
import {controlPanelForm} from "../../src/server/services/forms.js";

describe("menu routes", () => {
    it("shows the control panel", async () => {
        const response = await menuRouter.request("/internal/menu/nuke-modqueue", {method: "POST"});

        expect(response.status).toBe(200);
        await expect(response.json()).resolves.toEqual({
            showForm: {name: "controlPanel", form: controlPanelForm},
        });
    });
});

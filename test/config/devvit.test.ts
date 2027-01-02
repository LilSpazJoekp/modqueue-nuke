import {readFileSync} from "node:fs";

import {describe, expect, it, vi} from "vitest";

vi.mock("@devvit/web/server", () => ({context: {}, reddit: {}, redis: {}, settings: {}}));

import {createApp} from "../../src/server/app.js";
import {CONFIRM_NUKE_FORM, CONTROL_PANEL_FORM} from "../../src/server/constants.js";

const config = JSON.parse(readFileSync(new URL("../../devvit.json", import.meta.url), "utf8"));
const packageJson = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

describe("devvit configuration", () => {
    it("has a route for exactly the configured endpoints", () => {
        const endpoints = [
            ...config.menu.items.map((item: { endpoint: string }) => item.endpoint),
            ...Object.values(config.forms),
            ...Object.values(config.triggers),
        ];
        const routes = createApp().routes.map(({path}) => path).filter((path) => !path.startsWith("/api/"));

        expect(routes.sort()).toEqual(endpoints.sort());
    });

    it("declares the forms the app shows", () => {
        expect(Object.keys(config.forms).sort()).toEqual([CONFIRM_NUKE_FORM, CONTROL_PANEL_FORM].sort());
    });

    it("only offers the nuke to moderators", () => {
        for (const item of config.menu.items) {
            expect(item.forUserType).toBe("moderator");
        }
    });

    it("runs build scripts that exist and write the configured server entry", () => {
        for (const script of Object.values<string>(config.scripts)) {
            expect(packageJson.scripts).toHaveProperty([script.replace("npm run ", "")]);
        }
        for (const {entry} of Object.values<{entry: string}>(config.post.entrypoints)) {
            expect(packageJson.scripts["build:client"]).toContain(`src/client/${entry}`);
        }
        expect(packageJson.scripts["build:client"]).toContain(`--outdir=${config.post.dir}`);
        expect(packageJson.scripts["build:server"]).toContain(
            `--outfile=${config.server.dir}/${config.server.entry}`,
        );
    });
});

import {settings} from "@devvit/web/server";

export async function getNumberSetting(name: string, defaultValue = 0) {
    const value = firstSettingValue(await settings.get(name));
    if (typeof value === "number") {
        return value;
    }
    if (typeof value === "string") {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : defaultValue;
    }
    return defaultValue;
}

function firstSettingValue(value: unknown) {
    return Array.isArray(value) ? value[0] : value;
}

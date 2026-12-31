import type {UiResponse} from "@devvit/web/shared";

export function toast(text: string): UiResponse {
    return {showToast: {text, appearance: "neutral"}};
}

/** Whether the text contains any of the keywords (one per line), or matches them as a single regular expression. */
export function matchesKeywords(keywords: string, text: string, useRegex = false) {
    if (useRegex) {
        return new RegExp(keywords, "i").test(text);
    }
    const normalized = text.toLowerCase();
    return keywords.split("\n").some((keyword) => normalized.includes(keyword.toLowerCase()));
}

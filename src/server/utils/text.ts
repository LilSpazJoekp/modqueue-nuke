type Detail = {name: string} & ({count: number} | {value: string});

/** Joins the items into a sentence fragment, such as "a, b, and c". */
export function humanList(items: string[]) {
    if (items.length <= 1) {
        return items[0] ?? "";
    }
    const last = items.at(-1);
    return `${items.slice(0, -1).join(", ")}${items.length > 2 ? "," : ""} and ${last}`;
}

/** Formats details as "(Name: value, ...)", leaving out empty values and counts that aren't positive. */
export function formatDetails(...details: Detail[]) {
    const elements = details
        .filter((detail) => "count" in detail ? detail.count > 0 : detail.value !== "")
        .map((detail) => `${detail.name}: ${"count" in detail ? detail.count : detail.value}`);
    return elements.length > 0 ? `(${elements.join(", ")})` : "";
}

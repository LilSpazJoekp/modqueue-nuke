export function pluralize(count: number, noun: string) {
    return `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;
}

export function formatDate(time: number) {
    const date = new Date(time);
    return date.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        ...(date.getFullYear() === new Date().getFullYear() ? {} : {year: "numeric"}),
        hour: "numeric",
        minute: "2-digit",
    });
}

/** Joins the items into a sentence fragment, such as "a, b, and c". */
export function joinList(items: string[]) {
    return new Intl.ListFormat("en").format(items);
}

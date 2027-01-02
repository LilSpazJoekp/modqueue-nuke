/** Finds the entries with every word of the search in their text, in any order and regardless of case. */
export function filterByText<T>(entries: T[], search: string, getText: (entry: T) => string): T[] {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length === 0 ? entries : entries.filter((entry) => {
        const text = getText(entry).toLowerCase();
        return words.every((word) => text.includes(word));
    });
}

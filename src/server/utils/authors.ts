/** Whether the username is one of the authors (one per line, with or without "u/"). Blank lines match nothing. */
export function matchesAuthors(authors: string, username: string) {
    return authors.split("\n").some((author) => normalizeUsername(author) === username.toLowerCase());
}

function normalizeUsername(username: string) {
    return username.trim().toLowerCase().replace(/^\/?u\//, "");
}

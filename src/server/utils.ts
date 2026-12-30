import type { Comment, Post } from "@devvit/web/server";

export type ModqueueItem = Comment | Post;

interface GenerateItemCountsParams {
    count?: number;
    name: string;
    value?: string;
}

/** Redis key for the item IDs a moderator's last scan matched, by the action to take on them. */
export function itemsKey(userId: string, action: "Remove" | "Approve" | "IgnoreReports"): string {
    return `${userId}_itemsTo${action}`;
}

export function isPost(item: ModqueueItem): item is Post {
    return isPostId(item.id);
}

export function isPostId(id: string): id is Post["id"] {
    return id.startsWith("t3_");
}

export function evaluateKeywordMatch(useRegex: boolean, keywords: string, body: string) {
    if (useRegex) {
        let regex: RegExp = new RegExp(keywords, "i");
        return regex.test(body);
    } else {
        let keywordsArray: string[] = keywords.split("\n");
        return keywordsArray.some((keyword: string) => body.toLowerCase().includes(keyword.toLowerCase()));
    }
}

export function formatAge({createdAt}: ModqueueItem): string {
    const ageInSeconds = (
        Date.now() - createdAt.getTime()
    ) / 1000;
    const seconds = ageInSeconds % 60;
    const minutes = Math.floor(ageInSeconds / 60) % 60;
    const hours = Math.floor(ageInSeconds / 3600) % 24;
    const days = Math.floor(ageInSeconds / 86400);

    let ageString = "";
    if (days > 0) {
        ageString += `${days} day${days === 1 ? "" : "s"} `;
    }
    if (hours > 0 && days < 2) {
        if (ageString != "") {
            ageString += ", ";
        }
        ageString += `${hours} hour${hours === 1 ? "" : "s"} `;
    }
    if (minutes > 0 && days === 0 && hours === 0) {
        if (ageString != "") {
            ageString += ", ";
        }
        ageString += `${minutes} minute${minutes === 1 ? "" : "s"} `;
    }
    if (seconds > 0 && days === 0 && hours === 0 && minutes === 0) {
        if (ageString != "") {
            ageString += ", ";
        }
        ageString += `${seconds} second${seconds === 1 ? "" : "s"} `;
    }
    ageString += "ago";
    return ageString.trim();
}

export function humanList(items: string[]): string {
    if (items.length === 0) {
        return "";
    }
    if (items.length === 1) {
        return items[0];
    }
    let workingItems = items.slice();
    const last = workingItems.pop();
    return workingItems.filter((value) => value.length > 0).join(", ") + (
        workingItems.length > 1 ? ", and " : " and "
    ) + last;
}

export function generateItemCounts(...items: GenerateItemCountsParams[]): string {
    let itemsCounts = "";
    let elements: string[] = [];
    items.forEach((item) => {
        if (item.count != undefined) {
            if (item.count > 0) {
                elements.push(`${item.name}: ${item.count}`);
            }
        } else if (item.value != undefined) {
            if (item.value != "") {
                elements.push(`${item.name}: ${item.value}`);
            }
        }
    });
    if (elements.length > 0) {
        itemsCounts = `(${elements.join(", ")})`;
    }
    return itemsCounts;
}

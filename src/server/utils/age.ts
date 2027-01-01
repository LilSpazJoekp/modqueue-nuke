const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Formats how long ago the date was, such as "1 day, 2 hours ago". */
export function formatAge(date: Date) {
    const ageInSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
    const days = Math.floor(ageInSeconds / DAY);
    const hours = Math.floor(ageInSeconds / HOUR) % 24;
    const minutes = Math.floor(ageInSeconds / MINUTE) % 60;

    if (days > 0) {
        const showHours = days < 2 && hours > 0;
        return `${pluralize(days, "day")}${showHours ? `, ${pluralize(hours, "hour")}` : ""} ago`;
    }
    if (hours > 0) {
        return `${pluralize(hours, "hour")} ago`;
    }
    if (minutes > 0) {
        return `${pluralize(minutes, "minute")} ago`;
    }
    return `${pluralize(ageInSeconds, "second")} ago`;
}

function pluralize(count: number, unit: string) {
    return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

import type {Post} from "@devvit/web/server";
import {T2} from "@devvit/web/shared";

export function isPostId(id: string): id is Post["id"] {
    return id.startsWith("t3_");
}

export function toUserId(id: string) {
    return T2(id.startsWith("t2_") ? id : `t2_${id}`);
}

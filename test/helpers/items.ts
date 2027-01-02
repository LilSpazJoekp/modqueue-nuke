import {vi} from "vitest";
import type {Comment, Post} from "@devvit/web/server";

export function makePost(overrides: Record<string, unknown> = {}): Post {
    return {
        id: "t3_post1",
        authorName: "alice",
        approvedAtUtc: 0,
        title: "A post",
        body: "Post body",
        score: 10,
        createdAt: new Date("2026-09-17T12:00:00Z"),
        distinguishedBy: undefined,
        numberOfReports: 0,
        userReportReasons: [],
        modReportReasons: [],
        removed: false,
        removedByCategory: undefined,
        spam: false,
        isApproved: vi.fn(() => false),
        isStickied: vi.fn(() => false),
        ...overrides,
    } as unknown as Post;
}

export function makeComment(overrides: Record<string, unknown> = {}): Comment {
    return {
        id: "t1_comment1",
        postId: "t3_post1",
        authorName: "alice",
        approvedAtUtc: 0,
        body: "Comment body",
        score: 10,
        createdAt: new Date("2026-09-17T12:00:00Z"),
        distinguishedBy: undefined,
        numReports: 0,
        userReportReasons: [],
        modReportReasons: [],
        removed: false,
        spam: false,
        isApproved: vi.fn(() => false),
        isStickied: vi.fn(() => false),
        ...overrides,
    } as unknown as Comment;
}

import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

// BB's generated IDs use a ten-character suffix without 0, 1, l or o.
export const THREAD_ID = /^thr_[23456789abcdefghijkmnpqrstuvwxyz]{10}$/;
const id = z.string().regex(THREAD_ID);
const input = z.strictObject({ threadId: id });
const link = z.object({
  id,
  title: z.string().nullable(),
  titleFallback: z.string().nullable(),
  archivedAt: z.number().nullable(),
});
const links = z.array(link.extend({ messageSeq: z.int().nonnegative().optional() }));
export type ThreadLink = z.infer<typeof links>[number];

export const SIDE_CHAT_PLUGIN = "side-chat";
const sideChat = link.extend({ createdAt: z.number(), isBusy: z.boolean() });
export type SideChat = z.infer<typeof sideChat>;

export function isSideChat(thread: {
  id: string;
  sourceThreadId: string | null;
  originKind: string | null;
  originPluginId: string | null;
  visibility: string;
  deletedAt: number | null;
}, threadId: string): boolean {
  return thread.id !== threadId && thread.sourceThreadId === threadId && thread.deletedAt === null &&
    thread.visibility === "hidden" && thread.originKind === "fork" && thread.originPluginId === SIDE_CHAT_PLUGIN;
}

export const sideChatContract = defineRpcContract({
  createSideChat: {
    input: z.strictObject({ sourceThreadId: id, anchorText: z.string() }),
    output: z.object({ threadId: id }),
  },
});

export const rpcContract = defineRpcContract({
  sideChats: {
    input,
    output: z.array(sideChat),
    tags: ({ threadId }, chats) => ["forks", `sideChats:${threadId}`, ...chats.map(({ id }) => `chat:${id}`)],
  },
  setSideChatArchived: {
    input: z.strictObject({ threadId: id, chatId: id, archived: z.boolean() }),
    output: z.object({ ok: z.literal(true) }),
  },
  forks: {
    input,
    output: links,
    tags: () => ["forks"],
  },
  incoming: {
    input,
    output: z.object({ links, hasMore: z.boolean() }),
    tags: () => ["incoming"],
  },
  outgoing: {
    input,
    output: links,
    tags: ({ threadId }, rows) => [
      `messages:${threadId}`,
      ...rows.map(({ id }) => `thread:${id}`),
    ],
  },
});

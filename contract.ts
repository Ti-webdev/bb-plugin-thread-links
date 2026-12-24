import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

// BB's generated IDs use a ten-character suffix without 0, 1, l or o.
export const THREAD_ID = /^thr_[23456789abcdefghijkmnpqrstuvwxyz]{10}$/;
const id = z.string().regex(THREAD_ID);
const input = z.strictObject({ threadId: id });
const links = z.array(z.object({
  id,
  title: z.string().nullable(),
  titleFallback: z.string().nullable(),
  archivedAt: z.number().nullable(),
  messageSeq: z.int().nonnegative().optional(),
}));
export type ThreadLink = z.infer<typeof links>[number];

export const rpcContract = defineRpcContract({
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

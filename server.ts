import type { BbPluginApi, PluginBbSdk } from "@get-bb/plugin-sdk";
import { rpcContract, type ThreadLink } from "./contract.ts";
import { findMentions, readMentions } from "./mentions.ts";

const BATCH_SIZE = 200;
const SEARCH_LIMIT = 50;

type Threads = PluginBbSdk["threads"];

async function loadForks(threads: Threads, threadId: string, signal: AbortSignal) {
  const forks = new Map<string, ThreadLink>();
  for (let offset = 0; ; offset += BATCH_SIZE) {
    const page = await threads.list({
      sourceThreadId: threadId, originKind: "fork", limit: BATCH_SIZE, offset, signal,
    });
    for (const fork of page) forks.set(fork.id, fork);
    if (page.length < BATCH_SIZE) return [...forks.values()];
  }
}

async function loadIncoming(threads: Threads, threadId: string, signal: AbortSignal) {
  // BB splits on '_' and centers the snippet on its first hit. Search for the unique suffix.
  const { active, archived } = await threads.search({
    query: threadId.slice("thr_".length), limitPerGroup: SEARCH_LIMIT, signal,
  });
  const links: ThreadLink[] = [];
  let hasMore = false;
  for (const { results, total, totalCapped } of [active, archived]) {
    hasMore ||= totalCapped || total > results.length;
    for (const { thread, matches } of results) {
      if (thread.id === threadId) continue;
      for (const { sourceKind, sourceSeq, text } of matches) {
        if (sourceKind !== "user_message" && sourceKind !== "assistant_message") continue;
        if (sourceSeq === null || !findMentions(text).has(threadId)) continue;
        links.push({ ...thread, messageSeq: sourceSeq });
        break;
      }
    }
  }
  return { links, hasMore };
}

async function loadOutgoing(threads: Threads, threadId: string, signal: AbortSignal) {
  const mentions = await readMentions(threads, threadId, signal);
  const ids = [...mentions.keys()];
  const links: ThreadLink[] = [];
  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    const targets = await threads.list({
      threadIds: ids.slice(start, start + BATCH_SIZE), limit: BATCH_SIZE, signal,
    });
    for (const thread of targets) {
      const messageSeq = mentions.get(thread.id);
      links.push(messageSeq === undefined ? thread : { ...thread, messageSeq });
    }
  }
  return links;
}

export default function plugin(bb: BbPluginApi): void {
  bb.rpc.register(rpcContract, {
    forks: ({ threadId }, ctx) => loadForks(bb.sdk.threads, threadId, ctx.experimental_signal),
    incoming: ({ threadId }, ctx) => loadIncoming(bb.sdk.threads, threadId, ctx.experimental_signal),
    outgoing: ({ threadId }, ctx) => loadOutgoing(bb.sdk.threads, threadId, ctx.experimental_signal),
  });

  const unsubscribe = bb.sdk.subscribe({
    event: "thread:changed",
    callback: ({ changes, metadata, id }) => {
      const hasThreadChange = changes.some((kind) =>
        ["thread-created", "thread-deleted", "archived-changed", "title-changed"].includes(kind),
      );
      const hasNewMessages = changes.includes("history-rewritten") || changes.includes("history-compacted") ||
        metadata?.eventTypes?.some((kind) =>
          ["client/turn/requested", "thread/context/cleared", "turn/completed"].includes(kind),
        ) || metadata?.statusChange?.status === "error";
      if (!hasThreadChange && !hasNewMessages) return;
      if (!id) return bb.rpc.experimental_invalidateAll();
      const tags = ["incoming"];
      if (hasThreadChange) tags.push("forks", `thread:${id}`);
      if (hasNewMessages) tags.push(`messages:${id}`);
      bb.rpc.experimental_invalidate(tags);
    },
  });
  bb.onDispose(unsubscribe);
}

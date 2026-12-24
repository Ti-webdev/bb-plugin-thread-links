import type { PluginBbSdk } from "@get-bb/plugin-sdk";
import { THREAD_ID } from "./contract.ts";

const THREAD_REFERENCE = /(?:\/threads\/|(?<![\p{L}\p{N}_.+@/\\-]|@thread:)(?:@thread:|@)?)(thr_[a-z0-9]+)(?:#msg=(0|[1-9]\d*))?(?![\p{L}\p{N}_+\/\\-]|\.[\p{L}\p{N}_])/gu;
const PAGE_SIZE = 50;

type Mentions = Map<string, number | undefined>;

export function findMentions(text: string, mentions: Mentions = new Map()): Mentions {
  for (const [, id, anchor] of text.matchAll(THREAD_REFERENCE)) {
    if (!THREAD_ID.test(id)) continue;
    const seq = Number(anchor);
    if (mentions.get(id) === undefined && Number.isSafeInteger(seq)) mentions.set(id, seq);
    else if (!mentions.has(id)) mentions.set(id, undefined);
  }
  return mentions;
}

export async function readMentions(
  threads: PluginBbSdk["threads"], threadId: string, signal: AbortSignal,
): Promise<Mentions> {
  const mentions: Mentions = new Map();
  const readPage = (cursor?: { anchorId: string; anchorSeq: number }) => threads.timeline({
    threadId, signal, segmentLimit: PAGE_SIZE, includeNestedRows: true, deferContent: true,
    beforeAnchorId: cursor?.anchorId, beforeAnchorSeq: cursor?.anchorSeq,
  });
  let page = await readPage();
  for (;;) {
    const rows = [...page.rows, ...page.pendingSteers];
    while (rows.length > 0) {
      const row = rows.pop();
      if (row?.kind === "turn" && row.children) rows.push(...row.children);
      if (row?.kind !== "conversation") continue;
      if (row.role === "user") {
        if (row.initiator === "system" || row.turnRequest.status === "rejected") continue;
        for (const { resource } of row.mentions) {
          if (resource.kind === "thread" && THREAD_ID.test(resource.threadId) && !mentions.has(resource.threadId)) {
            mentions.set(resource.threadId, undefined);
          }
        }
      }
      findMentions(row.text, mentions);
    }
    if (!page.timelinePage.olderCursor) break;
    page = await readPage(page.timelinePage.olderCursor);
  }
  mentions.delete(threadId);
  return mentions;
}

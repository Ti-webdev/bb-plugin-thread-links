import assert from "node:assert/strict";
import test from "node:test";
import { createFakePluginHost, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { findMentions } from "./mentions.ts";
import plugin from "./server.ts";

const threadId = "thr_abcdefghjk";
const target = "thr_98765432ab";
const archived = "thr_uvwxyz2345";
const deleted = "thr_aaaaaaaaaa";
const row = (id) => makeThreadResponse({ id, title: id, archivedAt: id === archived ? 100 : null });

test("accepts BB links and standalone IDs, not malformed IDs, filenames or embedded tokens", () => {
  assert.deepEqual([...findMentions(`(${target}), @${archived}#msg=0 /threads/${threadId}#msg=3`)], [
    [target, undefined], [archived, 0], [threadId, 3],
  ]);
  assert.equal(findMentions(`thr_x thr_abcd012345 ${target}.ts x${target} ${target}x x@thread:${target}`).size, 0);
});

test("rejects invalid query IDs and refreshes links on messages, not streaming deltas", async () => {
  let notify;
  const { bb, harness } = createFakePluginHost({
    sdk: { subscribe: ({ callback }) => { notify = callback; return () => {}; } },
  });
  plugin(bb);
  try {
    await assert.rejects(harness.behavior.callRpc("incoming", { threadId: "thr_x" }), { code: "invalid_input" });
    const append = (type) => notify({ id: threadId, changes: ["events-appended"], metadata: { eventTypes: [type] } });
    append("item/agentMessage/delta");
    append("client/turn/requested");
    assert.deepEqual(harness.inspection.experimental_rpcInvalidations, [["incoming", `messages:${threadId}`]]);
  } finally {
    await harness.lifecycle.dispose();
  }
});

// A search snippet is the source message. Its #msg= link points the other way.
test("forks and mentions keep direction, archived rows and the correct message anchor", async (t) => {
  const { bb, harness } = createFakePluginHost({
    sdk: {
      subscribe: () => () => {},
      threads: {
        list: ({ threadIds, sourceThreadId, originKind }) => {
          if (threadIds) return threadIds.filter((id) => id !== deleted).map(row);
          const fork = { ...row(archived), sourceThreadId: threadId, originKind: "fork" };
          const child = { ...row(target), parentThreadId: threadId };
          return [fork, child].filter((item) => item.sourceThreadId === sourceThreadId && item.originKind === originKind);
        },
        search: ({ query }) => {
          const match = (id, text, sourceKind = "assistant_message") => ({
            thread: row(id), matches: [{ text, sourceKind, sourceSeq: 42 }],
          });
          const group = (...items) => ({
            total: items.length, totalCapped: false,
            results: items.filter(({ matches }) => matches[0].text.includes(query)),
          });
          return {
            active: group(match(threadId, threadId), match(target, `${threadId}x`), match(target, threadId, "title")),
            archived: { ...group(match(archived, `See @thread:${target} and @thread:${threadId}#msg=7`, "user_message")), total: 51 },
          };
        },
        timeline: ({ beforeAnchorId }) => beforeAnchorId ? {
          rows: [{ kind: "conversation", role: "user", initiator: "user", text: `see @${target}#msg=0`,
            mentions: [{ resource: { kind: "thread", threadId: archived } }], turnRequest: { status: "accepted" } }],
          pendingSteers: [], timelinePage: { olderCursor: null },
        } : {
          rows: [
            { kind: "turn", children: [{ kind: "conversation", role: "assistant",
              text: `@thread:${threadId} @thread:${target} /threads/${target}#msg=8 @thread:${deleted}` }] },
            { kind: "work", text: "@thread:thr_bbbbbbbbbb" },
            { kind: "conversation", role: "user", initiator: "system", text: "@thread:thr_cccccccccc" },
          ],
          pendingSteers: [], timelinePage: { olderCursor: { anchorId: "older", anchorSeq: 8 } },
        },
      },
    },
  });
  t.after(() => harness.lifecycle.dispose());
  plugin(bb);
  const read = (method) => harness.behavior.callRpc(method, { threadId });
  assert.deepEqual((await read("forks")).map((link) => link.id), [archived]);
  const incoming = await read("incoming");
  assert.equal(incoming.hasMore, true);
  assert.deepEqual(incoming.links.map(({ id, messageSeq }) => [id, messageSeq]), [[archived, 42]]);
  assert.deepEqual((await read("outgoing")).map(({ id, messageSeq }) => [id, messageSeq]), [
    [target, 8], [archived, undefined],
  ]);
});

import assert from "node:assert/strict";
import test from "node:test";
import { experimental_BbHttpError as BbHttpError } from "@get-bb/plugin-sdk";
import { createFakePluginHost, makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import plugin from "./server.ts";

const threadId = "thr_abcdefghjk";
const chatId = "thr_98765432ab";
const other = "thr_aaaaaaaaaa";
const archived = "thr_uvwxyz2345";
const sideChat = (props = {}) => makeThreadResponse({
  id: chatId, sourceThreadId: threadId, lifecycleOwnerThreadId: threadId,
  visibility: "hidden", originPluginId: "side-chat", originKind: "fork", ...props,
});

function setup(t, threads) {
  const { bb, harness } = createFakePluginHost({ sdk: { subscribe: () => () => {}, threads } });
  plugin(bb);
  t.after(() => harness.lifecycle.dispose());
  return harness;
}

test("closed, busy and archived side chats are distinct from other hidden workers and visible forks", async (t) => {
  const chat = sideChat({ status: "active" });
  const closed = sideChat({ id: other, status: "idle" });
  const archive = sideChat({ id: archived, archivedAt: 77 });
  const others = [
    { visibility: "visible" }, { sourceThreadId: other }, { originPluginId: "worker" },
    { originKind: null }, { deletedAt: 123 }, { id: threadId },
  ].map((overrides, i) => sideChat({ id: `thr_bbbbbbbbb${i + 2}`, ...overrides }));
  const host = setup(t, {
    list: ({ sourceThreadId, includeHidden, originKind, originPluginId, archived, limit, offset }) => {
      if (!includeHidden || sourceThreadId !== threadId || originKind !== "fork" || originPluginId !== "side-chat") return [];
      if (offset === 0) return Array(limit).fill(chat);
      return [closed, archive, ...others].filter(row => archived === undefined || (row.archivedAt !== null) === archived);
    },
  });
  const chats = await host.behavior.callRpc("sideChats", { threadId });
  assert.deepEqual(chats.map(row => [row.id, row.archivedAt, row.isBusy]), [
    [chatId, null, true], [other, null, false], [archived, 77, false],
  ]);
});

test("restoring requires a live main thread; archive and restore only change the intended side chat once", async (t) => {
  let chat = sideChat({ status: "idle" });
  let isOwnerArchived = false;
  const writes = [];
  const host = setup(t, {
    get: () => chat,
    childSummary: () => ({ nonDeletedChildCount: 0, unarchivedDescendantCount: 0 }),
    archive: args => { writes.push(["archive", args.threadId]); chat = { ...chat, archivedAt: 50 }; return { ok: true }; },
    unarchive: args => {
      if (isOwnerArchived) {
        throw new BbHttpError({ status: 409, code: "invalid_request", message: "Lifecycle owner must be unarchived first", body: null });
      }
      writes.push(["restore", args.threadId]);
      chat = { ...chat, archivedAt: null };
      return { ok: true };
    },
  });
  const setArchived = archived => host.behavior.callRpc("setSideChatArchived", { threadId, chatId, archived });
  await setArchived(true);
  await setArchived(true);
  isOwnerArchived = true;
  await assert.rejects(setArchived(false), { code: "conflict", message: "Restore the main thread first." });
  isOwnerArchived = false;
  await setArchived(false);
  assert.deepEqual(writes, [["archive", chatId], ["restore", chatId]]);
  assert.ok(host.inspection.experimental_rpcInvalidations.some(tags => tags.includes(`sideChats:${threadId}`)));
});

test("stale or forged actions cannot archive unrelated threads or interrupt work", async (t) => {
  let chat;
  const writes = [];
  const host = setup(t, {
    get: () => chat,
    childSummary: () => ({ nonDeletedChildCount: 1, unarchivedDescendantCount: 1 }),
    archive: args => writes.push(args), unarchive: args => writes.push(args),
  });
  const update = archived => host.behavior.callRpc("setSideChatArchived", { threadId, chatId, archived });
  for (const props of [{ visibility: "visible" }, { sourceThreadId: other }, { originPluginId: "btw" }]) {
    chat = sideChat(props);
    await assert.rejects(update(true), /does not belong/);
    chat = { ...chat, archivedAt: 100 };
    await assert.rejects(update(false), /does not belong/);
  }
  for (const props of [{ status: "active" }, { queuedMessageCount: 1 }, { activeBackgroundAgentCount: 1 }]) {
    chat = sideChat(props);
    await assert.rejects(update(true), /Finish the reply/);
  }
  chat = sideChat({ status: "idle" });
  await assert.rejects(update(true), /child threads/);
  assert.deepEqual(writes, []);
});

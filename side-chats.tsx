import { useState, type ReactElement } from "react";
import { toast } from "sonner";
import type {
  ExperimentalPanelController,
  ExperimentalThreadActionTabProps,
  ExperimentalThreadChatMessageAction,
} from "@get-bb/plugin-sdk";
import {
  experimental_Icon as Icon,
  experimental_InfoList as InfoList,
  experimental_PluginRpcCallError as RpcError,
  experimental_ThreadContextCardRow as CardRow,
  experimental_useAppPanel as usePanel,
  experimental_useConversationOutline as useOutline,
  experimental_useRpcMutation as useMutation,
  experimental_useRpcQuery as useQuery,
  experimental_useThread as useThread,
  ThreadChat,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import { isSideChat, rpcContract as contract, SIDE_CHAT_PLUGIN, sideChatContract, type SideChat } from "./contract.ts";

export const SIDE_CHAT_TAB = { id: "side-chat-history", context: { kind: "thread" }, availability: "action" } as const;
const BUTTON = "inline-flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground hover:bg-state-hover hover:text-foreground disabled:opacity-50";

function openChat(panel: ExperimentalPanelController, threadId: string, title: string) {
  if (!panel.openTab({ tab: SIDE_CHAT_TAB, params: { threadId }, title })) {
    toast.error("Could not open the side panel.");
  }
}

function NewChat({ threadId }: { threadId: string }) {
  const panel = usePanel();
  const create = useMutation({ contract: sideChatContract, pluginId: SIDE_CHAT_PLUGIN, method: "createSideChat" });
  async function start() {
    try {
      const chat = await create.mutate({ sourceThreadId: threadId, anchorText: "" });
      openChat(panel, chat.threadId, "Side chat");
    } catch (error: unknown) {
      if (error instanceof RpcError && (error.code === "plugin_not_running" || error.code === "plugin_not_found")) {
        toast.error("Enable BB’s built-in Side Chat plugin to start a new chat.");
        return;
      }
      toast.error(error instanceof Error ? error.message : "Could not start a side chat.");
    }
  }
  return (
    <button type="button" className={BUTTON} aria-label="Start side chat" title="Start side chat"
      disabled={create.isPending} onClick={start}>
      <Icon name="Plus" className="size-3.5" aria-hidden />
    </button>
  );
}

interface ArchiveProps {
  threadId: string;
  chatId: string;
  isArchived: boolean;
  withLabel?: boolean;
}

function ArchiveAction({ threadId, chatId, isArchived, withLabel }: ArchiveProps) {
  const update = useMutation({ contract, method: "setSideChatArchived" });
  const label = isArchived ? "Restore" : "Archive";
  async function toggle() {
    try {
      await update.mutate({ threadId, chatId, archived: !isArchived });
      toast.success(isArchived ? "Side chat restored" : "Side chat archived");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Could not update this side chat.");
    }
  }
  return (
    <button type="button" className={BUTTON} title={`${label} side chat`} aria-label={`${label} side chat`}
      disabled={update.isPending} onClick={toggle}>
      <Icon name={isArchived ? "ArchiveRestore" : "Archive"} className="size-3.5" aria-hidden />
      {withLabel && label}
    </button>
  );
}

function ChatRow({ chat, threadId }: { chat: SideChat; threadId: string }) {
  const panel = usePanel();
  const { items } = useOutline(chat.id, "user", { enabled: !chat.title });
  const isArchived = chat.archivedAt !== null;
  const label = chat.title || items[0]?.preview || chat.titleFallback || `Side chat · ${new Date(chat.createdAt).toLocaleString()}`;
  function open() {
    // Only our own panel guarantees a read-only transcript for archived chats.
    if (!isArchived) {
      for (const { key, detail } of panel.getTabs().tabs) {
        if (detail.kind !== "plugin" || (detail.pluginId !== SIDE_CHAT_PLUGIN && detail.pluginId !== "side-chats")) continue;
        const { params } = detail;
        if (params && typeof params === "object" && "threadId" in params && params.threadId === chat.id && panel.selectTab(key)) return;
      }
    }
    openChat(panel, chat.id, label);
  }
  return (
    <li className="list-none">
      <CardRow icon={isArchived ? "Archive" : "SideChat"} label={label} title={`${label} · ${chat.id}`}
        trailing={chat.isBusy ? "Replying…" : undefined}
        action={<ArchiveAction threadId={threadId} chatId={chat.id} isArchived={isArchived} />}
        onClick={open} />
    </li>
  );
}

export function SideChatList({ threadId, chats }: { threadId: string; chats: SideChat[] }): ReactElement {
  const { thread } = useThread(threadId);
  const [isArchiveOpen, setArchiveOpen] = useState(false);
  const active: SideChat[] = [];
  const archived: SideChat[] = [];
  for (const chat of chats) (chat.archivedAt === null ? active : archived).push(chat);
  const listProps = {
    getKey: (chat: SideChat) => chat.id,
    renderItem: (chat: SideChat) => <ChatRow threadId={threadId} chat={chat} />,
  };
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between gap-2 pl-2 pr-1">
        <h4 className="text-xs font-medium text-muted-foreground">Side chats</h4>
        {thread?.archivedAt === null && <NewChat threadId={threadId} />}
      </div>
      {active.length > 0 && <InfoList items={active} {...listProps} />}
      {archived.length > 0 && (
        <details open={isArchiveOpen} onToggle={event => setArchiveOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer rounded px-2 py-1 text-xs text-muted-foreground hover:bg-state-hover">
            Archived ({archived.length})
          </summary>
          {isArchiveOpen && <InfoList items={archived} {...listProps} />}
        </details>
      )}
      {chats.length === 0 && <p className="px-2 text-xs text-muted-foreground">No side chats yet.</p>}
    </div>
  );
}

function History({ threadId }: { threadId: string }) {
  const chats = useQuery({ contract, method: "sideChats", input: { threadId } });
  return (
    <div className="h-full overflow-y-auto p-2 text-xs">
      {chats.isLoading && "Loading side chats…"}
      {chats.error && <button className={BUTTON} type="button" onClick={chats.refetch}>Retry loading side chats</button>}
      {chats.data && <SideChatList threadId={threadId} chats={chats.data} />}
    </div>
  );
}

function Conversation({ threadId, chatId }: { threadId: string; chatId: string }) {
  const sdk = useSdk();
  const { thread, status } = useThread(chatId);
  if (status === "loading") return <p className="p-3 text-xs">Loading side chat…</p>;
  if (!thread || !isSideChat(thread, threadId)) return <p className="p-3 text-xs" role="alert">Side chat unavailable.</p>;
  const isArchived = thread.archivedAt !== null;
  const sendToMain: ExperimentalThreadChatMessageAction = {
    id: "send-to-main", title: "Send to main thread", icon: "ArrowTurnBackward",
    experimental_item: ({ message }) => message.role !== "assistant" || !message.text.trim() ? null : {
      label: "Send to main thread",
      async run() {
        try {
          await sdk.threads.send({
            threadId, mode: "queue-if-active", senderThreadId: chatId,
            input: [{ type: "text", text: message.text, mentions: [] }],
          });
          toast.success("Sent to main thread");
        } catch (error: unknown) {
          toast.error(error instanceof Error ? error.message : "Could not send the reply.");
        }
      },
    },
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b px-2 py-1 text-xs text-muted-foreground">
        {isArchived ? "Archived side chat" : "Side chat"}
        <ArchiveAction threadId={threadId} chatId={chatId} isArchived={isArchived} withLabel />
      </div>
      <ThreadChat threadId={chatId} variant={isArchived ? "timeline" : "compact"} className="min-h-0 flex-1"
        experimental_messageActions={isArchived ? [] : [sendToMain]} />
    </div>
  );
}

export function SideChatPanel({ threadId, params }: ExperimentalThreadActionTabProps): ReactElement {
  if (params && typeof params === "object" && "threadId" in params && typeof params.threadId === "string") {
    return <Conversation key={params.threadId} threadId={threadId} chatId={params.threadId} />;
  }
  return <History threadId={threadId} />;
}

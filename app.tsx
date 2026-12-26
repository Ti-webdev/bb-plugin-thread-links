import type {
  ExperimentalThreadContextCardProps,
  ExperimentalThreadContextSegmentProps,
} from "@get-bb/plugin-sdk";
import {
  definePluginApp,
  experimental_Icon as Icon,
  experimental_InfoList as InfoList,
  experimental_InfoSection as InfoSection,
  experimental_THREAD_INFO_SECTION_GROUPS as groups,
  experimental_ThreadContextCardRow as CardRow,
  experimental_threadDisplayTitle as displayTitle,
  experimental_useRpcQuery as useQuery,
  experimental_useThread as useThread,
  experimental_useThreadTitleDisplayText as useTitle,
  useBbNavigate,
} from "@get-bb/plugin-sdk/app";
import { rpcContract as contract, type SideChat, type ThreadLink } from "./contract.ts";
import { SideChatList, SideChatPanel, SIDE_CHAT_TAB } from "./side-chats.tsx";

const TITLE = "Related threads";

function useForkSource(threadId: string) {
  const { thread } = useThread(threadId);
  const sourceId = thread?.originKind === "fork"
    ? thread.sourceThreadId ?? thread.parentThreadId
    : null;
  const { thread: source } = useThread(sourceId ?? "");
  if (!source || source.visibility === "hidden" || source.id === threadId) return null;
  // BB already draws “Forked from” for active sources in this project.
  if (source.archivedAt === null && source.projectId === thread?.projectId) return null;
  return source;
}

interface Links {
  threadId: string;
  chats: SideChat[];
  sections: { label: string; icon: string; rows: ThreadLink[] }[];
  count: number | undefined;
  errors: { refetch(): Promise<void> }[];
  hasMore: boolean;
  visible: boolean;
}

function useLinks(threadId: string): Links {
  const source = useForkSource(threadId);
  const input = { threadId };
  const forks = useQuery({ contract, method: "forks", input });
  const sideChats = useQuery({ contract, method: "sideChats", input });
  const incoming = useQuery({ contract, method: "incoming", input });
  const outgoing = useQuery({ contract, method: "outgoing", input });
  const sections = [
    { label: "Forked from", icon: "Fork", rows: source ? [source] : [] },
    { label: "Forks", icon: "Fork", rows: forks.data ?? [] },
    { label: "Mentioned in", icon: "ArrowLeft", rows: incoming.data?.links ?? [] },
    { label: "Mentions", icon: "ArrowUpRight", rows: outgoing.data ?? [] },
  ];
  const chats = sideChats.data ?? [];
  const count = sections.reduce((total, { rows }) => total + rows.length, chats.length);
  const queries = [forks, incoming, outgoing, sideChats];
  const errors = queries.filter((query) => query.error);
  const hasMore = incoming.data?.hasMore ?? false;
  const isPartial = hasMore || errors.length > 0;
  return {
    threadId, chats, sections, errors, hasMore,
    count: isPartial || queries.some((query) => query.isLoading) ? undefined : count,
    visible: count > 0 || isPartial,
  };
}

function LinkRow({ link, icon }: { link: ThreadLink; icon: string }) {
  const navigate = useBbNavigate();
  const title = useTitle(displayTitle(link));
  const { id, messageSeq, archivedAt } = link;
  return (
    <li className="list-none">
      <CardRow
        icon={icon}
        label={title}
        title={`${title} · ${id}${messageSeq === undefined ? "" : ` · #${messageSeq}`}`}
        trailing={
          <>
            {archivedAt !== null && <Icon name="ArchiveRestore" aria-label="Archived" className="size-3" />}
            {messageSeq !== undefined && `#${messageSeq}`}
          </>
        }
        onClick={() => navigate.toThread(id, messageSeq === undefined ? {} : { messageSeq })}
      />
    </li>
  );
}

function LinkGroups({ threadId, chats, sections, errors, hasMore }: Links) {
  return (
    <div className="space-y-2">
      {chats.length > 0 && <SideChatList threadId={threadId} chats={chats} />}
      {sections.map(({ label, icon, rows }) => rows.length > 0 && (
        <div key={label}>
          <h4 className="px-2 pb-0.5 text-xs font-medium text-muted-foreground">{label}</h4>
          <InfoList<ThreadLink>
            items={rows}
            getKey={({ id }) => id}
            renderItem={(link) => <LinkRow link={link} icon={icon} />}
          />
        </div>
      ))}
      {hasMore && <p className="px-2 text-xs text-muted-foreground">“Mentioned in” may be incomplete. BB reached its search limit.</p>}
      {errors.length > 0 && (
        <CardRow
          icon="ArrowReloadHorizontal"
          label="Some links failed to load. Retry"
          onClick={async () => { await Promise.allSettled(errors.map(({ refetch }) => refetch())); }}
        />
      )}
    </div>
  );
}

function LinksSection({ threadId }: ExperimentalThreadContextCardProps) {
  const links = useLinks(threadId);
  if (!links.visible) return null;
  return (
    <InfoSection label={TITLE} count={links.count}>
      <LinkGroups {...links} />
    </InfoSection>
  );
}

function Summary({ threadId, isExpanded, onToggle, toggleRef }: ExperimentalThreadContextSegmentProps) {
  const { count } = useLinks(threadId);
  return (
    <button type="button" ref={toggleRef} onClick={onToggle} aria-expanded={isExpanded}
      aria-label={count === undefined ? TITLE : `${TITLE}: ${count}`} title={TITLE}
      className="flex items-center gap-1 rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-state-hover hover:text-foreground">
      <Icon name="Link" className="size-3.5" aria-hidden />
      {count}
    </button>
  );
}

function Details({ threadId, isExpanded, onToggle, collapseRef }: ExperimentalThreadContextSegmentProps) {
  const links = useLinks(threadId);
  if (!isExpanded) return null;
  return (
    <div className="max-h-64 overflow-y-auto px-2 pb-2">
      <button type="button" ref={collapseRef} onClick={onToggle} aria-expanded
        aria-label="Collapse related threads" className="flex w-full items-center justify-between px-2 py-1 text-xs font-medium">
        {TITLE}<Icon name="ChevronUp" className="size-3.5" aria-hidden />
      </button>
      <LinkGroups {...links} />
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_tab({
    ...SIDE_CHAT_TAB,
    title: "Side chat history",
    icon: "SideChat",
    layout: "flush",
    component: SideChatPanel,
  });
  app.slots.experimental_threadContextItem({
    id: "thread-links",
    title: TITLE,
    group: groups.related,
    order: 20,
    card: { section: LinksSection },
    banner: {
      summary: Summary,
      details: Details,
      useVisible: ({ threadId }) => useLinks(threadId).visible,
    },
  });
});

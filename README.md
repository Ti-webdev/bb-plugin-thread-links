# Thread Links

Reopen a side chat, trace a fork or jump to a mention from BB's Thread Context.

![Thread Context showing side chats, forks and mentions for the command palette discussion](./screenshots/thread-context.png)

## Install

Requires BB 0.52 or later with plugin SDK 0.6.329 or later. Search for **Thread Links** in the BB Community marketplace or run:

```sh
bb plugin install thread-links@bb-community
```

## Use

Open **Related threads** in Thread Context. In a narrow pane, select the link icon above the composer. The section stays hidden when there are no links.

- **Forked from** opens the source, including archived sources and sources in other projects. If BB already shows it, the plugin skips that row.
- **Forks** opens a direct fork of the current thread.
- **Side chats** lists the current thread's side conversations, even after you close their tabs. Select a chat to reopen it, or **+** to start another. For your first side chat, choose **Side chat history** from the side panel's new-tab menu and select **+**.
- **Mentioned in** opens the message in another thread that mentioned this one. The number is the message sequence in that thread.
- **Mentions** opens a thread referenced in the current conversation. Links with `#msg=` open the target message.

Each list shows a thread once. A thread can appear in more than one list.

## Side chat history

Use **Archive** on a chat's row or in the open panel. Expand **Archived** to read a conversation without restoring it. Select **Restore** to continue. Restore the main thread first if it is archived too.

![An archived side chat about keyboard shortcuts with the Restore action](./screenshots/archived-side-chat.png)

Closing a tab does not archive the chat. BB may archive unused chats automatically. Thread Links won't archive a chat while it is replying, has queued work or has child threads.

## Compact view

In a narrow pane, expand **Related threads** above the composer to follow a link without opening the side panel.

![A link back to the command palette discussion above a follow-up draft](./screenshots/compact-links.png)

## Coverage and privacy

The plugin reads thread metadata, BB search results and the current thread's conversation through the BB SDK. It recognizes structured thread mentions, textual thread IDs and BB thread links. It can show links across projects and to archived threads.

Incoming links depend on the search index and matching text in the returned snippets. The plugin requests up to 50 active and 50 archived search results, then checks them for exact thread IDs. If BB reports more results, the section warns that the list may be incomplete.

The side chat list includes only hidden forks created by BB's built-in Side Chat for this thread. In an active chat opened in the Thread Links panel, **Send to main thread** sends the selected assistant reply as a message to the main thread.

The plugin keeps no separate message index and requires no API key or paid account. It uses your BB server and the built-in Side Chat plugin. Sending messages uses your configured agent as usual.

## Local development

Use Node.js 24 or later, npm and the BB CLI. From the repository root:

```sh
npm ci
npm run typecheck
npm test
bb plugin build
bb plugin install .
```

For an existing local installation, rebuild and run `bb plugin reload thread-links`.

## License

[MIT](./LICENSE) © 2026 Ti-webdev.

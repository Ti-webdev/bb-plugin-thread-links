# Thread Links

Find the source of a fork, explore branches and follow mentions without leaving BB's Thread Context.

![Thread Context showing the source, forks and mentions of a command palette discussion](./screenshots/thread-context.png)

## Install

Requires BB 0.52 or later with plugin SDK 0.6.329 or later. Search for **Thread Links** in the BB Community marketplace or run:

```sh
bb plugin install thread-links@bb-community
```

## Use

Open **Related threads** in Thread Context. In a narrow pane, select the link icon above the composer. The section stays hidden when there are no links.

- **Forked from** opens the source, including archived sources and sources in other projects. If BB already shows it, the plugin skips that row.
- **Forks** opens a direct fork of the current thread.
- **Mentioned in** opens the message in another thread that mentioned this one. The number is the message sequence in that thread.
- **Mentions** opens a thread referenced in the current conversation. Links with `#msg=` open the target message.

Each list shows a thread once. A thread can appear in more than one list.

![A link back to the command palette discussion above a follow-up draft](./screenshots/compact-links.png)

## Coverage and privacy

The plugin reads thread metadata, BB search results and the current thread's conversation through the BB SDK. It recognizes structured thread mentions, textual thread IDs and BB thread links. It can show links across projects and to archived threads.

Incoming links depend on the search index and matching text in the returned snippets. The plugin requests up to 50 active and 50 archived search results, then checks them for exact thread IDs. If BB reports more results, the section warns that the list may be incomplete.

No third-party service receives your messages. The plugin does not maintain a separate message index, change your threads or require a paid account or API key.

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

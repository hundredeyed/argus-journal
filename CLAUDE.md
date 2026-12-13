# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

This is the `journal` module of Argus, in a repository of its own. It is developed inside the Argus core
(`hundredeyed/argus`), as `modules/journal/` there, and follows the core's CLAUDE.md: its language rules, code
style, Fastify conventions and the module contract (`docs/module-contract.md` there). The core's tools check it:
`npm run verify` and `npm test` here (see README.md). `MODULE.md` is written with the core's `argus-module-docs`
skill. A release is a tag `v<version>` matching `package.json`.

## Notes

- `journal` records prompts sent to AI agents and their answers in `journal.entries` (Postgres). It needs `terminals` and records every `terminal.send` through its `onCall()` listener (run before the send answers; the terminal's `agent`/`project` labels from `terminal.get`); answers to those come only from clients (`POST /responses`), never from the screen. The conversations of the ACP agents of `terminals` it records itself, turn by turn (`recordAgent`, through `agents.subscribe`/`get`/`list`/`found`). Sizes are counted by Postgres (`octet_length`, `char_length`). Its tests (`test/journal.test.ts`) run against the Docker Postgres, which the operator's own server may share, so they never drop the schema: each works in a project of its own.
- The pictures of ACP agents' conversations are kept in `journal.images` (bytea), fetched with terminals' `agents.image()` (`recordAgent`): a prompt's with the prompt, a tool call's with the answer after it. One over 1 MiB is made smaller by `pictures.ts` (`sharp`: at most 2560 px, WebP at quality 85/70/55). `sharp` is the module's own dependency, in its own `node_modules` (`argus install` runs npm there); the core does not have it for it.
- `ignore()` (0.2.3): the operator did not want the dreaming agents of the memory module in the history (2026-12-13). The journal cannot tell such an agent itself (it needs only `terminals`, and a role is the `agents` module's), so the module that starts one says so, by its id, before the agent's first turn ends; `journal.ignored` keeps the ids, since a restarted journal records every agent it finds again. It is the one thing that deletes entries.

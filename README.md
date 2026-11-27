# argus-journal

The `journal` module of [Argus](https://github.com/hundredeyed/argus), a tiny server for AI, built like vim. Version
0.1.0; it works with Argus ^0.2.0 and needs [terminals](https://github.com/hundredeyed/argus-terminals).

a record of the prompts sent to AI agents and of their answers, in Postgres. Every `terminal.send` through `terminals` is recorded before the send answers, with the terminal and its labels `agent` and `project`; a client may also post a prompt (`POST /api/journal/prompts`), and posts each answer as it gets it (`POST /api/journal/responses`, `replyTo` naming the prompt); the journal keeps the text, its size in bytes and characters, the time, the agent, the project, the terminal and any `meta`, and gives them back newest first, filtered by those, a page at a time (`GET /api/journal/entries`), or one prompt with its answers (`GET /api/journal/entries/<id>`). It also records the conversations of the ACP agents of `terminals` itself, turn by turn, and lists them as sessions (`GET /api/journal/sessions`, then `GET /api/journal/entries?session=<id>`), which stay after an agent is forgotten. It does not read answers off the screen. It needs Postgres and the `terminals` module.

## Install

```sh
argus install hundredeyed/argus-terminals     # it needs terminals
argus install hundredeyed/argus-journal
argus restart
```

`argus install` takes the newest version that this Argus and the modules installed beside it work with; `@<version>`
pins one, `@^0.1` keeps to a range. `argus update` moves it on later, never to a version that breaks a module.
`argus skill journal` describes every endpoint; [MODULE.md](MODULE.md) describes the module in full.

## Develop

A module is developed inside the Argus core, where `argus install` puts it:

```sh
git clone git@github.com:hundredeyed/argus.git && cd argus && npm install
node cli/src/main.ts install hundredeyed/argus-terminals
node cli/src/main.ts install hundredeyed/argus-journal
cd modules/journal && git switch main       # install checks out a release; work on main
```

In `modules/journal/`, with the core's tools: `npm run verify` (format, lint, types: the core's rules), `npm test`
(the Docker stores of the core, `docker compose up -d --wait` there, for the tests that need them), and from the
core's folder `node cli/src/main.ts check journal` for the module contract. The tests import the core's code and test
helpers by relative path (`../../../src/`, `../../../test/helpers.ts`), and the fake herdr-core from the terminals module beside it (`../../terminals/test/fake-hc.ts`).

## Release

Raise `version` in `package.json` (and `argus.updated`), commit, tag `v<version>` and push the tag:
`argus update` takes it wherever the modules that need this one allow.

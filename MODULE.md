## Purpose

`journal` keeps a record of the prompts sent to AI agents and of the answers they gave. Every prompt sent through the
`terminals` module (`terminal.send`) is recorded on its own, and so is the whole conversation of every ACP agent of
`terminals` (`agent.*`): its prompts and its answers, turn by turn, with their pictures (those sent with a prompt, and
the screenshots its tool calls took or read), a large one made smaller. A client can also post prompts, and posts the
answers of the agents it drives through terminals. The journal stores the text with when it happened, its size, the
agent, the project, the terminal and any other metadata, and gives the entries back newest first, filtered, a page at a
time, or an ACP agent's conversation as a session.

## Problem

Whoever drives several agents (through herdr-core terminals or otherwise) loses track of what was asked, of whom, for
which project, and what came back. Terminal scrollback disappears, and every agent keeps its history in its own
format, if at all. Without this module each client would keep its own log files or its own database table.

The journal sees what goes through the Argus server: what is sent with `terminal.send` through the `terminals`
module, and the conversations of the ACP agents `terminals` runs, prompts and answers and their pictures, which it
reads from `terminals` (`agents.get`, `agents.image`). It does not see text a person types into a terminal, `hc send`
run outside the server, or what an agent sends to another agent through herdr-core directly. It does not read answers
off a terminal's screen: for an agent in a terminal, the client posts them.

## Concepts

- **Entry**: one prompt or one answer. Its fields:
  - `id`: an integer Postgres gives it; ids rise in the order entries arrive.
  - `kind`: `prompt` or `response`.
  - `at`: when it was sent or received, as the client says (`at` in the body), else when the journal got it.
  - `createdAt`: when the journal got it.
  - `sizeBytes`, `sizeChars`: the size of `content` in UTF-8 bytes and in characters (code points), counted by
    Postgres.
  - `content`: the text, 1 to 1,000,000 characters.
  - `agent`, `project`, `terminal`: labels, 1 to 200 characters each, or `null`.
  - `replyTo`: for a response, the `id` of the prompt it answers, or `null`.
  - `meta`: any other JSON object, `{}` when none was given.
  - `images`: the pictures kept with it, in the order they came; `[]` for most entries.
- **Recorded send**: a prompt the journal took from a `terminal.send`. `content` is the `text` sent, `terminal` the
  terminal's address (`t7`, `box/t7`) even when the send named it by name, `agent` and `project` the terminal's labels
  of those names (set with `terminal.run` or `terminal.label`), and `meta` is `{ "via": "terminal.send", "turn": N }`,
  `turn` being herdr-core's turn the text went in on. Its `at` (and `createdAt`) is when the journal recorded it, just
  after herdr-core answered the send, not when the text went in: with `"wait": true` herdr-core answers when the wait
  ends (the turn ended, or the wait ran out of time), so `at` is then.
- **Recorded conversation**: the journal records the conversations of the ACP agents of `terminals` (`agent.*`)
  itself, each turn when it ends: the prompt (and any prompt sent into the turn while it ran) as a prompt, each of the
  agent's own answers as a response to the prompt before it. `agent` is the agent's name, `project` the last part of
  its folder, `terminal` its terminal, and `meta` is `{ "via": "agent", "session": <the agent's id>, "index": <the
  entry's index in the conversation>, "kind": "claude", "cwd": ..., "on": <its machine, when not here> }`. Tool calls
  and subagents' words are not recorded, but their pictures are (see **Picture**); a prompt of pictures alone is
  recorded as `[2 attached]`, and its pictures are kept with it. Files sent with a prompt are not kept. A turn still on is
  recorded when it ends. Conversations already there when the journal starts (agents herdr-core kept) are recorded
  then; `session` and `index` keep an entry from being recorded twice.
- **Picture**: a picture of a recorded conversation, fetched from `terminals` (`agents.image`) when the turn is
  recorded. One sent with a prompt is kept with the prompt. One a tool call gave (a screenshot the agent took or read,
  a subagent's too) is kept with the agent's answer that follows the tool call in the same turn; when no answer
  follows, with the last answer before it; when the agent did not answer in words, with the turn's prompt, after the
  prompt's own. An entry's `images` describe its pictures, each
  `{ id, mimeType, bytes, width, height, originalMimeType, originalBytes }`; `GET /api/journal/images/<id>` gives one.
  A picture of at most 1 MiB (1,048,576 bytes) is kept as it came. A larger one is scaled down to at most 2560 pixels
  on its longest side and stored as WebP at quality 85, else 70, else 55, the first that fits in 1 MiB (the last one
  when none does); `originalMimeType` and `originalBytes` say what it was. This loses detail: fine text in a large
  screenshot may blur. A picture that cannot be read, or that would not get smaller, is kept as it came. Pictures are
  kept once: the session, the index of the prompt's or tool call's entry and the picture's place in it name each one.
- **Session**: one recorded conversation, named by the agent's id. `GET /api/journal/sessions` lists them, the latest
  first, each `{ session, agent, project, kind, cwd, startedAt, updatedAt, prompts, entries, first }` (`first`: the
  start of its first prompt), filtered by `query` (the text, as one phrase, in any case, in any entry or in the agent's
  name) and `project`; `GET /api/journal/entries?session=<id>` gives its entries. A session stays after its agent is
  forgotten (`agent.rm`).
- An entry never changes once added, and no endpoint edits or deletes one. One thing does delete: a module that
  starts agents for a task of the server's own (the memory's dreaming agent) tells the journal to **ignore** such an
  agent (`ignore()`, 0.2.3). Nothing of its conversation is recorded from then on, what was recorded of it is
  deleted, and it is not among the sessions: the journal is the history of what people asked of agents.
- **Prompt and responses**: a response names its prompt with `replyTo`. A prompt may have any number of responses; a
  response cannot answer another response.
- **Page**: `GET /api/journal/entries` answers `{ entries, next }`, newest first. `next` is the `before` to pass for
  the next page, `null` on the last one.

## Examples

A client that sends every prompt through the Argus server does three things:

1. Labels each terminal once, with `agent` and `project`: in `terminal.run` (`labels`) or with `terminal.label`.
   Without them the recorded prompts have no agent and no project.
2. Sends each prompt with `POST /api/terminals/terminal.send`, and nothing more: the journal records it before the
   send answers. It does not also post the prompt to `POST /api/journal/prompts`, which would record it twice; that
   endpoint is for prompts that do not go through `terminal.send`.
3. Posts each answer of the agent to `POST /api/journal/responses`. The answer of `terminal.send` is herdr-core's
   and does not carry the journal's id, so the `replyTo` is the id of the terminal's latest prompt, from
   `GET /api/journal/entries?terminal=<address>&kind=prompt&limit=1`. That prompt is there by then, since it is
   recorded before the send answers.

Send a prompt to an agent through `terminals`, with the terminal labelled first so the record carries agent and project:

```sh
curl -s -X POST -H "Authorization: Bearer $(argus token)" -H 'content-type: application/json' \
  -d '{"terminal":"t7","labels":{"agent":"reviewer","project":"argus"}}' http://127.0.0.1:7700/api/terminals/terminal.label
curl -s -X POST -H "Authorization: Bearer $(argus token)" -H 'content-type: application/json' \
  -d '{"terminal":"t7","text":"Review src/auth.ts for error paths."}' http://127.0.0.1:7700/api/terminals/terminal.send
```

The journal has recorded it when the send answers. Its id, for the answer's `replyTo`, is that of the terminal's
latest prompt:

```sh
curl -s -H "Authorization: Bearer $(argus token)" \
  'http://127.0.0.1:7700/api/journal/entries?terminal=t7&kind=prompt&limit=1'
```

```json
{
  "entries": [
    {
      "id": 41,
      "kind": "prompt",
      "at": "2026-11-24T18:02:11.512Z",
      "createdAt": "2026-11-24T18:02:11.512Z",
      "sizeBytes": 35,
      "sizeChars": 35,
      "content": "Review src/auth.ts for error paths.",
      "agent": "reviewer",
      "project": "argus",
      "terminal": "t7",
      "replyTo": null,
      "meta": { "via": "terminal.send", "turn": 12 },
      "images": []
    }
  ],
  "next": 41
}
```

Record a prompt sent some other way:

```sh
curl -s -X POST -H "Authorization: Bearer $(argus token)" -H 'content-type: application/json' \
  -d '{"content":"Review src/auth.ts for error paths.","agent":"reviewer","project":"argus","terminal":"t7","meta":{"model":"claude-opus-5-5"}}' \
  http://127.0.0.1:7700/api/journal/prompts
```

```json
{
  "id": 41,
  "kind": "prompt",
  "at": "2026-11-24T18:02:11.512Z",
  "createdAt": "2026-11-24T18:02:11.512Z",
  "sizeBytes": 35,
  "sizeChars": 35,
  "content": "Review src/auth.ts for error paths.",
  "agent": "reviewer",
  "project": "argus",
  "terminal": "t7",
  "replyTo": null,
  "meta": { "model": "claude-opus-5-5" },
  "images": []
}
```

Record the agent's answer to it:

```sh
curl -s -X POST -H "Authorization: Bearer $(argus token)" -H 'content-type: application/json' \
  -d '{"content":"Two error paths are not handled.","replyTo":41,"agent":"reviewer","project":"argus"}' \
  http://127.0.0.1:7700/api/journal/responses
```

```json
{
  "id": 42,
  "kind": "response",
  "at": "2026-11-24T18:03:40.101Z",
  "createdAt": "2026-11-24T18:03:40.101Z",
  "sizeBytes": 32,
  "sizeChars": 32,
  "content": "Two error paths are not handled.",
  "agent": "reviewer",
  "project": "argus",
  "terminal": null,
  "replyTo": 41,
  "meta": {},
  "images": []
}
```

A prompt with its answers:

```sh
curl -s -H "Authorization: Bearer $(argus token)" http://127.0.0.1:7700/api/journal/entries/41
```

```json
{
  "id": 41,
  "kind": "prompt",
  "content": "Review src/auth.ts for error paths.",
  "replyTo": null,
  "responses": [{ "id": 42, "kind": "response", "content": "Two error paths are not handled.", "replyTo": 41 }]
}
```

(The other fields of each entry are left out here; the answer has them all.)

The prompts of one project and agent since a time, two at a time:

```sh
curl -s -H "Authorization: Bearer $(argus token)" \
  'http://127.0.0.1:7700/api/journal/entries?kind=prompt&project=argus&agent=reviewer&since=2026-11-24T00:00:00Z&limit=2'
```

```json
{ "entries": [{ "id": 45, "kind": "prompt" }, { "id": 41, "kind": "prompt" }], "next": 41 }
```

The next page passes `before=41`. The filters are `kind`, `agent`, `project`, `terminal`, `replyTo` (the responses
to one prompt), `session` (the entries of one recorded conversation), `since` (at or after) and `until` (before), all
optional and combined with "and".

A recorded answer of an ACP agent that took a screenshot, from its session's entries:

```sh
curl -s -H "Authorization: Bearer $(argus token)" 'http://127.0.0.1:7700/api/journal/entries?session=a1b2c3d4&limit=1'
```

```json
{
  "entries": [
    {
      "id": 57,
      "kind": "response",
      "content": "The form is there; the Save button is disabled.",
      "replyTo": 56,
      "meta": { "via": "agent", "session": "a1b2c3d4", "index": 9, "kind": "claude", "cwd": "/home/me/argus" },
      "images": [
        {
          "id": 7,
          "mimeType": "image/webp",
          "bytes": 412806,
          "width": 2560,
          "height": 1600,
          "originalMimeType": "image/png",
          "originalBytes": 3301442
        }
      ]
    }
  ],
  "next": 57
}
```

(Other fields left out.) The picture itself, as stored, with its type as `Content-Type`:

```sh
curl -s -H "Authorization: Bearer $(argus token)" -o shot.webp http://127.0.0.1:7700/api/journal/images/7
```

From another module, with `"argus": { "needs": { "modules": { "journal": "^0.2.0" } } }` in its `package.json`:

```ts
const { journal } = app.modules
const prompt = await journal.addPrompt({ content: 'Run the tests.', agent: 'builder', project: 'argus' })
await journal.addResponse({ content: 'All 412 tests pass.', replyTo: prompt.id, agent: 'builder' })
```

## API for other modules

```ts
addPrompt(prompt: { content: string; at?: string; agent?: string; project?: string; terminal?: string; meta?: Record<string, unknown> }): Promise<Entry>
```

Stores a prompt and resolves to the new entry. The input is not checked against the route's schema: the caller keeps
to it. Rejects with the Postgres error when the insert fails.

```ts
addResponse(response: { content: string; replyTo?: number; at?: string; agent?: string; project?: string; terminal?: string; meta?: Record<string, unknown> }): Promise<Entry>
```

Stores a response. With `replyTo`, rejects with an error carrying `statusCode` 404 and `code` `JOURNAL_NOT_FOUND`
when no entry has that id, or `statusCode` 400 and `code` `JOURNAL_NOT_A_PROMPT` when it is a response.

```ts
list(query?: { kind?: 'prompt' | 'response'; agent?: string; project?: string; terminal?: string; replyTo?: number; session?: string; since?: string; until?: string; limit?: number; before?: number }): Promise<{ entries: Entry[]; next: number | null }>
```

What `GET /api/journal/entries` answers. `limit` defaults to 50 and is cut to 500.

```ts
get(id: number): Promise<(Entry & { responses?: Entry[] }) | null>
```

One entry, a prompt with its `responses` oldest first; `null` when there is none.

```ts
sessions(query?: { query?: string; project?: string; limit?: number }): Promise<Session[]>
```

What `GET /api/journal/sessions` answers in `sessions`. `limit` defaults to 100 and is cut to 500.

```ts
image(id: number): Promise<{ mimeType: string; data: Buffer } | null>
```

A picture kept with an entry, its bytes as stored, as `GET /api/journal/images/:id` gives it; `null` when there is
none of that id.

```ts
ignore(session: string): Promise<void>
```

Stops keeping the conversation of an ACP agent (its id, as `agent.start` answered it): the entries recorded of it
(`meta.via` `agent`) and their pictures are deleted, and none is recorded again, by this server or one started
later. It waits for a recording of that agent that runs. Calling it again does nothing. There is no way back.

Every `Entry` these give has its `images`. All seven use Postgres.

The module also uses `terminals`: its `onCall()`, for the sends it records, with `call('terminal.get')` for the
terminal's address and labels; and `agents.subscribe()`, `agents.found()`, `agents.list()`, `agents.get()` and
`agents.image()`, for the agents' conversations and their pictures. It adds nothing else to the API for that.

## Events

Not applicable: the journal publishes no events. Read new entries with `list()` or `GET /api/journal/entries`.

## Settings

Not applicable: the module takes no settings.

## Storage

Postgres, schema `journal`, created at the module's start if missing (under an advisory lock, so two servers starting
at once do not race):

- `journal.entries`: `id` (bigserial), `kind`, `at`, `created_at`, `size_bytes`, `size_chars`, `content`, `agent`,
  `project`, `terminal`, `reply_to` (references `journal.entries (id)`), `meta` (jsonb).
- `journal.ignored`: `session`, `at`: the agents whose conversations are not kept.
- `journal.images`: `id` (bigserial), `entry_id` (references `journal.entries (id)`, on delete cascade), `session`,
  `entry_index` and `n` (where the picture came from; unique together), `created_at`, `mime_type`, `size_bytes`,
  `width`, `height`, `original_mime_type`, `original_bytes`, `data` (bytea).
- Indexes on `(at desc, id desc)`, `reply_to`, `(agent, at desc)`, `(project, at desc)` and
  `(meta->>'session', id)`; on `journal.images (entry_id, id)`.

Entries and pictures outlive restarts. A picture takes up to about 1 MiB (more when even WebP at quality 55 does not
fit, or when it could not be made smaller), so a session with many screenshots grows the database by megabytes. The
module never deletes anything; to clear the journal, drop the schema `journal` and restart.

## Failure modes

- Postgres not enabled in the config: the module does not start, and its prefix answers 503 `ARGUS_MODULE_FAILED`.
- Postgres down at start: the server refuses to start, as for any enabled store.
- `terminals` disabled or failed: the journal does not start either (it needs it), and answers 503. Without herdr-core
  `terminals` still runs, and so does the journal.
- A `terminal.send` that herdr-core refused is not recorded. A send whose record fails (Postgres lost) still goes
  through: `terminals` logs `a listener of terminals calls failed`, and that prompt is missing from the journal. When
  herdr-core cannot answer `terminal.get` for the terminal, the record keeps the terminal as the send named it and has
  no agent or project.
- Each recorded send costs a `terminal.get` and an insert before the sender gets its answer.
- Postgres lost after start: every endpoint answers 500 `internal error` until it is back; nothing is queued, so a
  prompt posted meanwhile is not recorded.
- Bad input: 400 from Fastify for a missing or empty `content`, a label over 200 characters, an `at`, `since` or
  `until` that is not an ISO 8601 date-time, a `limit` over 500. Fields the schema does not name are dropped, not
  refused.
- `replyTo` naming no entry: 404 `JOURNAL_NOT_FOUND`; naming a response: 400 `JOURNAL_NOT_A_PROMPT`.
- `GET /api/journal/entries/:id` with no such entry, `GET /api/journal/images/:id` with no such picture: 404
  `JOURNAL_NOT_FOUND`.
- A picture `terminals` no longer has (its agent was forgotten before the turn was recorded) is skipped and logged as
  `a picture of a conversation could not be had`. One `sharp` cannot read is kept as it came and logged as `a picture is
  kept as it came, not smaller`. A picture that could not be stored (Postgres lost) stops the recording of that turn,
  logged as `an agent's conversation could not be recorded`; the next turn's recording tries it again.
- Making a large picture smaller takes some CPU time (libvips, off the main thread) while the turn is recorded; the
  agent and the server's requests do not wait for it.
- Limits: `content` up to 1,000,000 characters, but the server's request body limit (1 MiB) comes first; `meta` is
  not limited beyond that.

## Security

The module reaches its own schema in Postgres, and herdr-core only through `terminals`, read only: `terminal.get` for
each recorded send, and the whole conversation and pictures of every ACP agent (`agents.list`, `agents.found`,
`agents.get`, `agents.image`), which it copies into its tables. Whoever holds the access token can read every prompt
and answer ever recorded, and add entries with any `at`, `agent` or `project`: the journal trusts what it is told.
Prompts often carry secrets pasted into them; they are stored as sent, unencrypted, so the database deserves the same
care as the prompts. The same holds for the pictures: a screenshot shows whatever was on the screen. `sharp` (libvips,
native code) reads the header of every picture and decodes those over 1 MiB; the pictures come from agents'
conversations (a prompt's pictures from whoever sent it through `terminals`), not from callers of the journal's routes.

## Not for

- Answers read off a terminal's screen: the client posts the answers it has.
- Prompts that do not go through the Argus server: post them with `POST /api/journal/prompts`.
- Full-text search or analytics: filter by labels and time here, and query `journal.entries` directly for more.
- Logs of the server or of modules: those go to the server's log.

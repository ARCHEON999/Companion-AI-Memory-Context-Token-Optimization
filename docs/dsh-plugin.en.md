# DeepSeek Harness companion memory v0.5

[中文](dsh-plugin.md) · [Download](https://github.com/ARCHEON999/Companion-AI-Memory-Context-Token-Optimization/raw/refs/heads/main/dist/archeon999-dsh-companion-memory-0.5.0.tgz) · [Commands](../dsh-plugin/README.md) · [Test report](package-validation.en.md)

Try it with a small detail you can check yourself.

1. In DeepSeek Harness open **Plugins → Add plugin**, enter the absolute path of the downloaded `.tgz`, install and choose **Enable now**. You can also use the extracted `dsh-plugin` folder. Keep a linked folder in place. Restart if prompted.
2. In a **new blank chat** send `/companion on Fish` on its own. Wait for confirmation. If the command is missing, check activation before sharing personal text.
3. Optionally send `/companion persona Warm, playful and a little stubborn` and `/companion pin Listen first when I am upset` separately.
4. Say “I bought a red stamp near the Giant Wild Goose Pagoda in Xi’an.” Wait for a reply and check `/companion list stamp`.
5. In another blank chat send `/companion on Fish`, then ask “Do you remember that time in Xi’an?” With two visits on record it may ask which one you mean. Your model chooses the wording.

Reopening an enabled chat restores the binding. New chats require activation. A shared name shares memories. The default is `main`. Use a different name for another companion. This text plugin includes no avatar. It leaves other conversations alone and does not install into the DeepSeek website, phone app or Coopanion.

## Will it bring things up?

By default it waits for a cue. Enable `/companion proactive on` and tell it “I worked overtime and felt exhausted.” A future “I'm tired” may prompt a tentative question. With competing explanations or a current cause it holds back. A recognized refusal such as “don't mention overtime” suppresses retrieval now. On successful completion it switches off proactive mode across that space and makes matching events cue-only. Use `/companion proactive off` any time.

- **use** allows a clear match. **ask** suggests a gentle check. **silent** offers no proactive candidate. The model can always leave the topic alone. Wording and judgment depend on the model.
- Local rules recognize a small set of work, study and travel associations. Each emotion allows one proactive attempt per space per 24 hours. Explicit requests bypass that cooldown.
- Hypotheses have a separate table, a source and a seven-day expiry. In proactive mode a completed turn can produce a local reflection, at most twice a day and six hours apart. No timers, extra model calls or remote embeddings. DSH features such as title generation may make their own calls.

## How each turn works

1. The command binds a fresh session. Tool access is disabled there and four corresponding tool instruction sections are hidden. Host identity and other instructions remain. Each step accepts one human text message. Tools, attachments and unfamiliar history formats are unsupported and stop processing.
2. [Storage](../dsh-plugin/lib/store.js) indexes user text and visible replies only after successful completion. Session and message IDs prevent retries from adding duplicate entries. Questions and assistant responses cannot become user facts. Identical statements contribute up to three mentions per Beijing day. Interrupted turns, obvious credentials and recognized no-save requests are skipped. Pattern detection is fallible.
3. [Search](../dsh-plugin/lib/search.js) uses local segmentation, adjacent Chinese characters and an inverted SQLite index. Use ordinary words or supply matching tags in both statement and query for precise filtering, e.g. `#place:Xian #person:Li #item:camera #topic:photography #type:trip #time:spring`. Tags intersect. Explicit years filter event years. The recorded date alone only indicates when the user spoke.
4. [Ranking](../dsh-plugin/lib/plan.js) considers up to 64 hot candidates from the past 14 days. It combines lexical overlap, recency, repetition and signs of unfinished business. Details usually shorten after three days and cool after seven, or up to fourteen for repeated statements. Cold matching uses the index first, then ranks up to 64 hits without penalizing age. At most three return. These heuristics can miss paraphrases, dates, places or emotional nuance.
5. The [window](../dsh-plugin/lib/window.js) uses DSH compaction events to replace the last memory prefix and excess history while retaining the original session log. It keeps up to six complete pairs from the last 72 hours. For a reply with reasoning, only a visible-text excerpt of the latest pair may return. The memory and recent-history allowances are 1,600 and 2,000 UTF-8 bytes respectively. Pins get 160, state, recent details and topical facts get 320 each, and recall gets 480. You control the persona and pinned habits. Mood signals fade gradually and hypotheses cannot rewrite the persona.

## Storage and deletion

Use a single-user profile. The database at `companion-memory/memory.sqlite` under that profile is **unencrypted**. Anyone controlling this profile can access its named spaces. Other applications with file access can still read it. Your model receives the current message, the retained window and selected memories.

Find IDs with `/companion list keyword`. Use `/companion only 7`, `/companion correct 7 <new statement>` or `/companion forget 7`. Corrections and deletion also handle identical copies, indexes and hypotheses, and invalidate older retained exchanges. Review paraphrased entries separately. `/companion clear CONFIRM` clears the entire named space.

**Before uninstalling**　DSH has its own session log including command results. While loaded, the plugin uses `sessionLogDeepSeek.registerExclusion` to exclude participating session IDs from the extra `dsh_session_log` upload. The exclusion survives `/companion off` using a retained ID. Unloading or removing the plugin ends the exclusion. To prevent a backlog upload, check **Settings → General → Upload Session Log when using the official model API** first. Global settings are untouched. Plugin deletion cannot erase DSH logs, backups or data already sent. Use a new chat for work.

## Compatibility

Tested 2026-12-14 with the macOS DSH desktop distribution `0.2.2-rc.5` in an isolated headless profile. Requires Node 24 with `node:sqlite`, Host commands, session, projection, tools and session-log exclusion services. Actual serialized requests were captured at a local simulated endpoint. No paid API, personal account or human companionship testing. Other versions and the graphical installation flow are unverified.

<details>
<summary>Historical v0.4 integration review and broader targets from 2026-10-30</summary>

The earlier implementation status below is historical. Use the guide above for the current feature set.

## What was checked

The desktop package inspected read-only on 2026-10-30 was `0.2.1-rc.3`, application ID `com.deepseek.dsh`. Its metadata declares build commit `be72761ee1a6736ebcdf4f3739363b083ae53c98`. It includes the Cordis plugin loader, official plugin-development documentation, sessions, storage, compaction, timers, and tool-policy modules.

The official [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) repository was also checked at public snapshot `ce7073d51254c26cd63b22a60835b8f948deb447`. The installed build commit could not be found in the public repository, so these are not treated as identical versions. The route below is supported by the bundled documentation and public source; the active DSH configuration and runtime interfaces still need inspection before activation. The public snapshot already deprecates `agent/request`; a new plugin should not depend on it.

The supplied “Soul Console / persoul-worker” screenshot shows another developer's service. It illustrates their idea, but does not establish that this memory system is built into official DSH or connected to this repository.

## Available extension points

| Need | Verified host capability | Project status |
| --- | --- | --- |
| Incrementally process completed dialogue | `sessionProjections`, committed session events, and watermarks | Extraction and restoration not implemented |
| Keep originals, event cards, indexes, and reflections separate | Host-side `storageDomain` and durable backends; retain original session logs | Concrete records and migrations not implemented |
| Preserve character, relationship habits, and current state | Agent-scoped `systemPrompt.section()`; `agent.inject()` when replayable context is needed | Limits, gradual updates, and deduplication not implemented |
| Cue-based recall and optional proactive recall | Host-side permission and scope checks followed by bounded retrieval | Not implemented; permissions cannot rely on the model alone |
| Decide whether to mention, ask, or stay silent | Give limited candidates to the main response and choose expression in that same generation | Prompts provided; runtime validation pending |
| Actually reduce old history sent to the model | Official `compaction` service and replaceable backend; record summary replacements while retaining raw events | Integration and request verification pending |
| Prevent tools from bypassing cold retrieval | Agent-scoped `tools.restrict()` and `tools.guard()` | Every archive-reading route needs checking |
| Background maintenance with call limits | Host lifecycle, timers, storage; `inject()` does not wake an agent, `followup()` does | Durable accounting and cancellation not implemented |

This supports a Host / Cordis plugin. An MCP memory-search tool can supply retrieval, but usually cannot control DSH's existing history, general file tools, and background calls on its own. Connecting MCP is not sufficient evidence of context savings.

## One conversation turn

1. A user sends a message. The host resolves the user, companion, and topic, then applies deletion, suppression, and “only when asked” restrictions.
2. It selects character/current state, recent details, and relevant facts from hot memory. Ordinary hot events use semantic relevance, recency, and valid user mentions; core character and current continuity are protected separately.
3. An explicit recall cue allows cold retrieval. With proactive mode separately enabled, current context may also open an allowed topic. Place, date, people, objects, and topic narrow the search before a few candidates are returned. Cold retrieval does not penalize an event merely for being old.
4. The main response chooses natural use, a tentative question, or silence about the past. “You were tired from overtime last time” may support “Is it work again?”, not the claim “You worked overtime today.”
5. Before dispatch, the host deduplicates, reduces retained history, and checks the complete request budget. After completion, it archives the original dialogue and advances memory by committed source IDs and watermarks. The assistant repeating a detail does not increase its heat.
6. Only newly completed interactions queue maintenance. No new content means no maintenance call. A separate reflection area may hold sourced, expiring hypotheses; it cannot turn them into things the user experienced.

Use the existing [base design](design.en.md), [continuity](persona-continuity.en.md), [vector ranking](vector-ranking.en.md), and [proactive recall](proactive-memory.en.md). DSH does not receive a second, larger budget.

## Two easy mistakes

**Adding memory does not reduce history.** DSH builds requests from its session log, and messages are frozen at model dispatch. `agent/pre-step` handles the incoming batch; it is not an arbitrary full-history deletion interface. Neither `agent/request` nor `llm/stream` should secretly rewrite it. Older history needs official compaction, preserving tool-call pairing, locking, and replay records.

Material added by `agent.inject()` also becomes retained history. Injecting at most 1,600 tokens per turn can still accumulate across ten turns. An implementation must retire superseded recalls and snapshots, bound recent history, and inspect the **complete request actually sent to the model**. System prompts, tool definitions, current input, and active tool protocol are accounted for separately; changing prompts repeatedly may also affect caching.

**Timers do not make reflection free.** Do not periodically scan the entire cold archive or wake the main companion to “think of something.” Background work processes only newly completed, authorized events and coalesces them while idle. Example limits are two attempts per day, at least six hours apart, and 2,000 input / 300 output tokens per attempt. Failures, retries, embeddings, and reranking share the configured allowance.

Storage provides atomic durability for individual KV calls, not automatic transactions across several records. Persist a reservation before dispatch; serialize work or use verified version checks, and retain idempotency keys, watermarks, and the last attempt time. Restart and midnight must not clear the limits. DSH's token meter uses approximate text estimates; it is not a hard billing limit for Chinese. Without reliable counting or an output cap, disable background model calls and retain rule-based archiving.

## First implementation scope

Start with one companion and one user scope: a Host plugin, independent storage, and bounded retrieval, without changing other agents. Cue-based recall remains the default; proactive mode is separately enabled. Memory remains 160 pinned + 960 hot + 480 recalled tokens. Proactive candidates, events, and any visible reflection share that final 480 tokens.

Protect core character, current relationship habits, and unfinished matters. Update recent state gradually from sources; compress fading events into summaries before moving them out of active memory. Retain originals and provenance except for explicit deletion. Reflections are separate, inspectable, and expiring; corrections or deletion of sources invalidate their derivatives.

Begin with an existing durable backend in the active configuration. Consider PostgreSQL / pgvector only if measured scale or query performance requires it. The screenshot's use of PG does not make a new database a prerequisite for this plugin.

General file, search, shell, subagent, or other tools may bypass retrieval budgets if they can read the full cold archive. Check and restrict each relevant route within the companion's scope. A rule on one search tool is not filesystem isolation for the whole computer.

Internal recurrent state is a separate [experiment](recurrent-state-experiment.en.md). This investigation found no DSH DeepSeek API interface for exporting and restoring Gated DeltaNet hidden state; it is not included as a plugin capability.

## When can it be called a working plugin?

- [ ] Inspect the active configuration and runtime interfaces; name supported DSH versions and disable unsupported functions with a clear reason.
- [ ] Complete the bundle, configuration, storage migrations, and rollback; confirm the requested behavior after installation.
- [ ] Preserve character baseline, recent details, watermarks, and background allowance across sessions, restart, and midnight.
- [ ] Inspect final requests: old originals and expired recalls stop repeating, tool protocol stays valid, and memory and recent history each stay bounded.
- [ ] Recover original records from old place/date/object cues; do not treat weak emotion as causal evidence; honor proactive rejection and “only when asked.”
- [ ] Propagate corrections, deletion, and revoked access to reflections, summaries, vectors, and caches; do not silently restore visible memories from old logs or backups.
- [ ] Make zero background calls without new events; keep concurrent work, failures, timeouts, and restarts within persisted reservations.
- [ ] Include extraction, retrieval, embeddings, background work, retries, and cache costs in comparisons, then publish measured results.

All of these are pending acceptance checks. There is no measured savings percentage or “never forgets” result yet.

## Interface sources

Links are pinned to the inspected public snapshot. The installed runtime still requires live inspection.

- [Official plugin practices](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/preset/agent-preset/skills/cordis-plugin-development/references/practices.md): log-based truth, scope, injection, tool restrictions, and incremental projections.
- [Agent](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/core/agent/README.md) and [LLM](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/llm/llm/README.md): incoming messages, lifecycle, and frozen requests.
- [Compaction](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/compaction/compaction/README.md): summary replacement and retention of raw logs.
- [Storage](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/storage/storage/README.md), [Tools](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/core/tools/README.md), and [Session projection](https://github.com/deepseek-ai/deepseek-harness/blob/ce7073d51254c26cd63b22a60835b8f948deb447/packages/session/session-projection/README.md): durable data, tool policy, and incremental session state.

</details>

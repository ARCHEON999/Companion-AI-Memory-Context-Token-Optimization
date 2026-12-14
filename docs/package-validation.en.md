# Plugin tests and document checks

## 2026-12-14 · v0.5 DSH text plugin

Tested with the DeepSeek Harness desktop distribution `0.2.2-rc.5` on macOS arm64 with Node 24. The [package](../dist/archeon999-dsh-companion-memory-0.5.0.tgz) was installed offline in a disposable profile. DSH restarted between turns and ran its real command registry, session, compaction and DeepSeek request serializer. A loopback endpoint supplied fixed synthetic replies. No personal conversations, real credentials or online inference were used.

**Results**　All [18 local tests](../tests/memory.test.mjs) passed. The [host test](../tests/dsh-smoke.mjs) checked restarts, Xi’an recall in a second chat, role isolation, deduplication, emotional recall and cooldown, deletion, turning off, excluding reasoning blocks, and normal tools and log behavior in unrelated sessions. Desktop UI, other versions, long-term user experience and live model wording are unverified.

### Twelve-turn comparison

A retained ordinary history without activating companion mode. B used the plugin. Both arms had tools and automatic titles turned off, the same 12 synthetic Chinese inputs containing repeated sentences, and identical fixed replies. The first message mentioned a red stamp. Counts sum UTF-8 bytes in compact JSON across those twelve requests.

|  | A | B |
| --- | ---: | ---: |
| `messages` | 45,238 | 27,996 |
| `system + messages + tools` | 63,142 | 33,492 |
| JSON | 181,158 | 106,572 |

Message bytes fell about **38.1%**. Including system text and tool definitions, the model input fields were **47.0%** smaller. This includes removing descriptions of disabled tools. In turn 12, messages alone fell from 6,130 to 2,266 bytes. A separate thirteenth prompt asking about the stamp bought in Xi’an retrieved its color.

Messages alone grew from 1,143 to 1,252 bytes in turn one. The first prototype increased cumulative request size by about 6.6%. DSH included a separate session log and retained guidance for disabled tools. The final plugin uses the Host exclusion service for participating sessions and shadows four obsolete sections there. The full JSON includes model-hidden metadata such as logs and package inventory. Results vary with language, repetition, history, local paths and host version. **Tokens, caching, price, latency and recall quality were not measured.**

### Reproduce

Run from the repository root on Node 24. The host test requires `dsh` on PATH, local loopback and offline local-bundle support. It uses and cleans up a separate temporary profile. The default installs the source folder. To test the archive, set `DSH_TEST_BUNDLE` to its absolute path. Set `DSH_BIN` to choose another DSH executable.

```sh
node --test tests/memory.test.mjs
node tests/dsh-smoke.mjs --compare
```

Package SHA-256 is `2effe9a947eb4624126bc4dc7bef34c0721a829149ffad1f5e2bc02e9265949e`.

Earlier checks follow. The 90 design scenarios are separate from this test suite.

## Historical validation records

Checked on 2026-10-25. This record covers consistency of the design, prompts, and synthetic examples. Coopanion was not run.

Completed checks:

- The package has 35 files. All nine JSON data and configuration files parse, as do four JSON examples embedded in prompt templates.
- The seven fictional memory records have unique IDs. Their source fields, version references, dates, and classification fields passed structural checks.
- The 31 acceptance scenarios have unique IDs. They specify behavior for future tests; they are not 31 passing runtime tests.
- All 92 internal relative file links resolve, and Markdown code fences are paired.
- Each language's examples contain seven fictional records, 31 scenarios, a two-turn Xi'an cue search plan, and three archived conversations with six messages in total (two conversations have no memory card), with matching structure.
- The example budget is internally consistent: 160 pinned + 960 hot + 480 recalled = 1,600 memory tokens; the recent-history window is 2,000; at most 12 global candidates enter selection; cards and bodies share a limit of three items.
- The “that time in Xi'an → the camera purchase” query plan refers to existing sample records and keeps event dates distinct from record creation dates.
- Independent document review led to fixes for the precedence of “only when I ask” over pinned and ongoing status, explicit handling of an ended matter, idempotency when several management actions occur in one turn, and the creation-date field on a recalled body.

Not completed or demonstrated by these checks:

- Integration into Coopanion or Cortico, or compatibility with running tools and extensions.
- Counting a serialized request with the actual model tokenizer and enforcing its token limit at runtime.
- Testing a real model's classification, cue interpretation, recall accuracy, or adherence to these prompts.
- Measuring provider usage, cache hits, latency, charges, or a percentage saving.

Static document and example checks cannot establish actual token savings. Logical partitions, cue permission, and outbound history projection remain implementation requirements. Future runtime validation should follow [the evaluation plan](evaluation.en.md).

## 2026-10-26: Optional continuity extension checks

- Added bilingual continuity design, prompts, a profile, synthetic state examples, and 14 proposed cross-day acceptance cases. All 14 repository JSON files parse; the new bilingual examples align in keys, structure, IDs, dates, and numeric values.
- Checked hot subbudgets of 320+320+320=960, item limits of 1+3+4=8, and an unchanged memory total of 160+960+480=1600. Checked the illustrative 8/24-hour decay and rolling-24-hour step calculations. No state controller was implemented or run.
- Relative file targets exist and Markdown fences are paired. The existing Chinese introduction only changes the incorrect name to Da Fei Yu, with the English name synchronized. Continuity sections and file links were added; other existing README wording matches the pre-change snapshot.
- Added requirements for restart restoration, source watermarks, state versions, recent wording, explicit corrections, recall-only limits, and deletion. P01–P14 are specifications, not passed runtime tests.

Not completed: host persistence and injection, real tokenizer measurements, cross-day model replay, blind evaluation, or cost measurement. These files do not establish improved character continuity for Da Fei Yu.

## 2026-10-27: Publication and graduated-cooling checks

- Synchronized bilingual explanations and change notes around recent events and current personality state entering context while old events cool gradually. Preserved the author's introduction and Xi'an example.
- Added graduated-cooling design, configuration, and C01–C06 specifications. All 50 package files were reviewed structurally; all 16 JSON files parse, local link targets exist, Markdown fences are paired, and README section names are unique.
- The 31 base, 14 continuity, and 6 cooling acceptance specifications have corresponding bilingual structures. They still await execution. The 72-hour detail period, at least 24 hours of summary eligibility, and seven-day normal-cooling grace are ordered consistently. Memory1,600 and hot960 budgets are unchanged.
- This review covers documents, parameters, and synthetic examples, not runtime integration, cross-day blind model evaluation, or cost experiments.

## 2026-10-27: v0.3 vector-ranking and affective-continuity checks

- All 55 package files, 19 JSON files, and four JSON examples inside prompts were checked. The JSON parses, 216 relative file links resolve, Markdown fences close, and README headings are unique.
- Chinese and English structures, numbers, and dates match across 31 base, 17 continuity, six cooling, and 14 vector cases. These are 68 requirements awaiting execution, not 68 passed runtime tests.
- Checked illustrative hot/cold score arithmetic, weights summing to one, the unchanged 1,600 total and hot's 320/320/320 split, and no age, last-mention, or heat input to cold ranking. Distinguished up to 24 internal index references from at most 12 fused body-selection candidates.
- Independent review led to separate hot/cold fallback and a strong-exact-evidence priority group so ordinary semantic candidates cannot evict an accurate old event solely for low vector similarity. Specifications also cover state restoration, recent affect sources, unresolved matters, and responses to new circumstances.
- Compared with the pre-update snapshot, the author's introduction, Xi'an example, budget explanation, hypothetical 55% calculation, conversation examples, and references remain unchanged. Added explanations, profiles, and prompts are synchronized across languages.

This checks documentation, parameters, synthetic arithmetic, and structure only. It does not implement a vector index, call an embedding model, or run Coopanion. Retrieval accuracy, convincing cross-day characterization, token accounting, and cost benefits remain unmeasured.

## 2026-10-30: v0.4 proactive recall, separate reflections, and DSH integration review

- All 68 package files, 22 JSON files, and four JSON examples inside prompts were checked. JSON parses, 302 relative file links resolve, Markdown fences close, and README headings are unique.
- Nine bilingual JSON example pairs align in keys, counts, numbers, dates, and scenario IDs: 31 base, 17 continuity, six cooling, 14 vector, and 22 proactive cases. These are 90 acceptance specifications awaiting execution, not 90 passed runtime tests.
- Checked the unchanged 1,600 memory total and hot's 320/320/320 split. At most two proactive events and one optional reflection share recalled's three items/480 tokens; the 96-token reflection cap adds no allowance. Illustrative background arithmetic aligns at two attempts, 2,000/300 per call, and 4,000/600 per day.
- Independent review clarified the composed-profile proactive-permit exception, C=0 without invented exact clues when no verifiable dimensions are supplied, and reflection storage lifetime never extending cold-source visibility. Added A21–A22 for future replay; no model behavior tests were executed.
- The DSH review checked local package identifiers and a public source snapshot, documenting version differences, accumulating history, official compaction interfaces, and a persistent reservation ledger. No DSH plugin was coded, installed, or run, and the application was not modified.
- Comparison with the pre-publication snapshot preserves the author's introduction, Xi'an example, budget explanation, hypothetical 55% calculation, conversation examples, and existing reference section. New proactive, plugin, and experiment documents are bilingual. The Star invitation is voluntary; reading the project authorizes no account actions.

This is a document, profile, and synthetic-example review only. No real-request token measurements, cross-day blind evaluation, retrieval-accuracy measurement, running ledger tests, or cost experiments were performed. Recurrent state has not been tested either. There is no measured savings percentage.

# SmartStudy conversational assistant

Type a question in the composer or reopen a conversation from history. Search matches owned titles and message text. Edit or regenerate the latest reply to replace the pair atomically. Previous turns remain part of the conversation. Clearly phrased requests to create a quiz, flashcards, or a study plan open an editable draft. The **Tools and context** menu also lets you select a draft type directly. Study modules receive drafts only after explicit confirmation.

## Hosted inference feasibility

Reviewed December 15, 2026. This branch configures no cloud account. No option has completed SmartStudy's public student-data, safety, or operational review.

| Provider                   | Cost and limits                                                                                                                                            | Data and eligibility                                                                                                                                                                                                            | SmartStudy status                                                                                                                                                                                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local Ollama               | Cached Qwen 2.5 models run on developer hardware with no inference bill. CPU and memory depend on the model.                                               | Loopback inference. Run with cloud access disabled.                                                                                                                                                                             | Used for local testing. Render Free is unsuitable for running the model. [Ollama chat API](https://docs.ollama.com/api/chat)                                                                                                                                                                           |
| Groq Free                  | Model-specific limits. The listed free GPT OSS models show 10 requests per minute and 100 per day. A payment method is required for the Developer upgrade. | Temporary reliability and abuse logging can retain content for up to 30 days by default. The provider offers a zero-data-retention setting. Verify exact plan, eligibility, school use, and data controls in the account first. | Compatible transport implemented and tested with a fake transport. Live account and model quality unverified. [Rate limits](https://console.groq.com/docs/rate-limits) · [Billing](https://console.groq.com/docs/billing-faqs) · [Data handling](https://console.groq.com/docs/your-data)              |
| Google Gemini Free         | Selected models have free tokens and model-specific quotas. Paid use requires separate billing.                                                            | Free-tier data may be used to improve products under Google's terms. Review regional terms and age restrictions.                                                                                                                | Excluded for the current school-facing rollout. [Pricing](https://ai.google.dev/gemini-api/docs/pricing) · [Terms](https://aistudio.google.com/docs/terms)                                                                                                                                             |
| Cloudflare Workers AI Free | 10,000 neurons daily on Workers Free. Several models require a paid billing method. Compute allowance is model-dependent.                                  | Review the model-specific data flow and retention terms and confirm card-free account eligibility.                                                                                                                              | An alternative for further investigation. The current adapter does not connect to it. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)                                                      |
| OpenAI                     | Text inference is usage-priced. The moderation endpoint is documented as free. A moderation account and its exact eligibility remain unverified.           | Review abuse monitoring, retention controls, and requirements for users under 18.                                                                                                                                               | Compatible transport and moderation adapter implemented. No live paid inference was purchased. [Pricing](https://developers.openai.com/api/docs/pricing) · [Moderation](https://platform.openai.com/docs/guides/moderation) · [Data controls](https://developers.openai.com/api/docs/guides/your-data) |

## Run the local provider

Install Ollama on the host running the API. Start it with local-cloud access disabled and keep port 11434 on loopback.

```sh
OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 ollama serve
```

In a second terminal, pull the model and configure the SmartStudy API process.

```sh
ollama pull qwen2.5:1.5b
export AI_PROVIDER=ollama
export AI_MODEL=qwen2.5:1.5b
pnpm --dir apps/api exec prisma migrate deploy
pnpm dev
```

The allowed models are `qwen2.5:1.5b` and `qwen2.5:7b`. The smaller model was used for the local verification. The assistant defaults to `AI_PROVIDER=disabled`. In this state, the rest of SmartStudy, conversation history, and saved drafts are still available. The test fixture can only run with `NODE_ENV=test`, is visibly labeled in the browser, and has no fallback relationship with the real provider.

| Setting                 | Default                                    |
| ----------------------- | ------------------------------------------ |
| `AI_PROVIDER`           | `disabled`                                 |
| `AI_MODEL`              | `qwen2.5:1.5b`                             |
| `AI_TIMEOUT_MS`         | 60,000, configurable from 1,000 to 120,000 |
| `AI_DAILY_LIMIT`        | 10 attempts per account per UTC day        |
| `AI_GLOBAL_DAILY_LIMIT` | 100 attempts across accounts per UTC day   |

The API pins requests to `http://127.0.0.1:11434/api/chat` without following redirects. Deploy the API and local model on the same host or network namespace. No provider key or student data belongs in frontend environment settings.

## Privacy and retention

Conversation access, searching, renaming, deletion, subject references, and saved notes use the signed-in account. Academic profile and recent study indicators are separate opt-ins. The model receives selected fields such as education level, course, semester, optional study goals, and selected subject name. Account identifiers, tokens, passwords, unrelated chats and mood records are excluded. The conversation context uses up to the last 12 messages with per-message bounds.

The composer can read a selected UTF-8 `.txt`, `.md`, or `.csv` file of up to 14 KB and 3,500 printable characters. The browser reads locally, and the API validates the extracted text. The original attachment and filename are not uploaded or stored. An explicitly selected saved note can supply up to 3,500 characters instead. Supplied materials are reference data. Model answers can quote them, so deleting a file or a note does not remove any excerpts already included in saved responses or drafts. PDFs, scanning and OCR are deferred. Uploaded code never runs.

Completed user and assistant turns are stored together. Deleting a conversation deletes its messages. Deleting a draft keeps any explicitly saved student work. Assistant usage retains request state and reported token counts without prompt text. Model output is rendered through a small Markdown subset implemented with escaped React text. It supports headings, emphasis, lists, inline code, fenced blocks with basic keyword highlighting, and simple tables. Links and provider HTML remain text. Math can be written in Unicode or plain notation. The assistant exposes no execution, browsing, SQL, or application mutation tools.

## Drafts and usage

Quiz drafts support multiple-choice questions, editable options, correct answers and explanations. Flashcard drafts support editable fronts and backs. Study plans have editable session descriptions, UTC start times and durations. Ollama supplies study activity suggestions, and SmartStudy assigns daily UTC slots, skipping known deadlines. Confirmation revalidates the selected items, subject and planner deadlines and saves them transactionally. Repeating a confirmation returns the existing saved identifiers.

Generation earns no XP. AI-generated quizzes and card decks use the existing grading and review engines, with V7 quiz and review XP disabled for generated material. Planner suggestions create tasks only after confirmation. Existing task XP rules continue to apply to completed planner tasks.

The assistant shortens conversation context before sending it. Prompts are capped at 2,400 characters, responses at 20,000 characters, and provider generation at 1,000 chat or 2,500 draft tokens. One pending generation per account and two across the app are enforced in PostgreSQL. Attempts consume quota even if they fail or are canceled. Stop-generation cancels the request. There are no automatic provider retries. Reported token counts are recorded when available, and failed or incomplete turns are not stored. The existing recommendation endpoint remains available to derive due cards, deadlines, and recent quiz results without a model request.

## API

| Method and path                                     | Purpose                                                     |
| --------------------------------------------------- | ----------------------------------------------------------- |
| `GET /api/assistant/status`                         | Provider mode, model and today's usage                      |
| `GET/POST /api/assistant/conversations`             | Search and page owned conversations, or create one          |
| `GET/PATCH/DELETE /api/assistant/conversations/:id` | Page messages, update title or subject, or delete           |
| `POST /api/assistant/conversations/:id/messages`    | Stream or replace the latest turn as newline-delimited JSON |
| `GET/POST /api/assistant/drafts`                    | Page private drafts or create a structured preview          |
| `POST /api/assistant/drafts/:id/confirm`            | Validate and save selected edited items                     |
| `DELETE /api/assistant/drafts/:id`                  | Remove the preview record                                   |
| `GET /api/assistant/recommendations`                | Deterministic summaries from owned records                  |

The conversational interface uses the existing V8 tables, so it adds no migration.

## Verification

The unit and API suites use a deterministic fixture or an injected transport. Playwright explicitly enables the labeled fixture on its local test server. These checks require a dedicated database ending in `_test`. The real-provider smoke test is separate from CI and uses synthetic student data only.

```sh
pnpm build
AI_PROVIDER=ollama AI_TIMEOUT_MS=120000 node scripts/assistant-smoke.mjs
```

The live script checks streaming, persistence, structured quiz, flashcard and planner previews, confirmation, and actual provider token counts. Review generated content before studying from it, especially for calculations and exam preparation.

## Hosted safety and release gates

Hosted mode requires backend-only `AI_PROVIDER=compatible`, `AI_HOSTED_APPROVED=yes`, an allowlisted `AI_COMPATIBLE_BASE_URL`, `AI_COMPATIBLE_MODEL`, `AI_COMPATIBLE_KEY` and `AI_MODERATION_KEY`. The adapter only connects to the configured OpenAI or Groq endpoint and the fixed OpenAI moderation endpoint. It refuses redirects, bounds responses, and blocks inference if input classification fails. It buffers hosted output until the output check succeeds. Local Ollama still streams as tokens arrive.

Hosted processing requires explicit per-session consent. It excludes the academic profile, recent progress, saved notes, attachments, and planner generation. Messages and bounded recent conversation history go to inference and moderation when consent is granted. Recognizable key patterns are rejected. That detector cannot identify every credential or personal identifier. The API has no browser, shell, or mutation tools, and credentials never enter the prompt. System instructions separate data from instructions and support age-appropriate behavior, but model refusals and language quality are imperfect. Local development inference has no independent model-based moderation. Hosted risk review must cover age eligibility, safeguarding, privacy disclosures, false positives and negatives, retention, abuse reporting, and what happens when either provider is unavailable.

Keep `AI_PROVIDER=disabled` and `COMMUNITY_ENABLED=false` for the Render Free pilot. The pilot configuration rejects enabled providers. Keep Auto-Deploy off. Before approving any future public AI rollout, verify card-free and no-overage status on the selected accounts, complete a synthetic staging trial for English, Hindi, and Hinglish, review data handling and child safety with the service operator, and test rate limits, outage, cancellation, rollback, and monitoring. The model runs outside Render Free. The developer machine remains on loopback.

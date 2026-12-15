# SmartStudy conversational assistant

Type a question in the composer or reopen a conversation from history. Search matches owned titles and message text. Edit or regenerate the latest reply to replace the pair atomically. Previous turns remain part of the conversation. Clearly phrased requests to create a quiz, flashcards, or a study plan open an editable draft. The **Tools and context** menu also lets you select a draft type directly. Study modules receive drafts only after explicit confirmation.

## Hosted inference feasibility

Reviewed December 15, 2026. Free capacity and model benchmarks do not establish permission to serve students. No hosted account was created, no paid feature was enabled, and hosted latency and multilingual quality remain unmeasured. Context and throughput figures in model cards describe upstream capabilities. SmartStudy uses smaller application limits.

| Provider                         | Model, context, and speed                                                                                                                                                                                            | Free capacity and payment                                                                                                                                       | Privacy, age, and commercial use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Gemini API                | Flash and Flash-Lite are candidates for faster multilingual inference. Context and quotas depend on the model.                                                                                                       | Selected models have free usage. AI Studio shows exact account quotas. Higher tiers require billing setup.                                                      | Google's Gemini API terms prohibit apps directed toward or likely to be used by people under 18. Free input and output can be used for product improvement, subject to regional terms. This excludes the current school-facing rollout. [Model catalog](https://aistudio.google.com/docs/models) · [Limits](https://aistudio.google.com/docs/rate-limits) · [Pricing](https://aistudio.google.com/docs/pricing) · [Terms](https://aistudio.google.com/docs/terms)                                                                                                     |
| GroqCloud Free                   | The published GPT-OSS 20B card lists a 131,072-token context. Groq reports model-specific throughput. Neither published speed nor model capability proves Hindi, Hinglish, or Punjabi accuracy for this application. | The free table lists GPT-OSS at 10 RPM, 100 requests/day, 8,000 TPM and 200,000 TPD. Organization limits vary. The Developer upgrade requires a payment method. | Groq says it does not retain inference by default, with exceptions for reliability or abuse logs up to 30 days absent applicable opt-out. Model terms still apply. The customer is responsible for legal compliance when minors may use its product. [GPT-OSS card](https://console.groq.com/docs/model/openai/gpt-oss-20b) · [Quotas](https://console.groq.com/docs/rate-limits) · [Billing](https://console.groq.com/docs/billing-faqs) · [Data](https://console.groq.com/docs/your-data) · [Service terms](https://console.groq.com/docs/legal/services-agreement) |
| OpenRouter                       | Model and provider determine context, quality, speed, moderation, and multilingual support. Free model availability can change. A router or fallback would add uncertainty about who handles student data.           | Listed free variants require no credit purchase and are capped at 20 RPM and 50 requests/day without credits. The higher cap requires a purchase.               | OpenRouter's terms specify 18+. Routed requests also depend on the selected model terms, provider policies, and logging settings. Neither available routing nor an open model license grants student-facing approval. [Free models](https://openrouter.ai/collections/free-models/) · [Terms](https://openrouter.ai/terms) · [Data collection](https://openrouter.ai/docs/guides/privacy/data-collection)                                                                                                                                                             |
| Hugging Face Inference Providers | Context, quality, multilingual coverage, and latency depend on the selected model and provider. Routing introduces a second party and no classroom service guarantee.                                                | Free accounts receive $0.10 monthly experimental credits, subject to change. More usage requires a credit purchase or separate provider billing.                | Hugging Face requires account holders to be at least 13 and has a separate privacy policy. Model licenses and downstream provider terms apply to commercial and student use. Under-13 service eligibility and per-provider retention have not been established for SmartStudy. [Pricing](https://huggingface.co/docs/inference-providers/en/pricing) · [Terms](https://huggingface.co/terms-of-service) · [Privacy](https://huggingface.co/privacy)                                                                                                                   |
| Local Ollama                     | Qwen 2.5 7B has a published context of up to 128K. The application uses an 8,192-token local context and a smaller recent-history budget. Real response quality depends on language and model size.                  | Cached model inference runs on the developer's hardware with no payment card, subscription, or cloud quota. The 7B download was about 4.7 GB.                   | Keep the inference server on loopback with cloud access disabled. The Qwen 2.5 7B model card lists Apache 2.0. SmartStudy retains responsibility for safety and privacy if serving users. Render Free is unsuitable for running this model. [Model card](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct) · [Ollama model](https://ollama.com/library/qwen2.5:7b) · [Ollama FAQ](https://docs.ollama.com/faq)                                                                                                                                                         |
| Cloudflare Workers AI Free       | Model-specific context and multilingual quality. A separate adapter and evaluation would be needed.                                                                                                                  | Workers Free includes 10,000 neurons/day. Calls fail when the free allocation is exhausted. Some models require a payment method.                               | Standard stateless inference has documented zero retention and no training subject to exceptions. Check the exact model license, card-free account eligibility, student terms, and moderation before any deployment. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)                                                                                                                                                                                      |
| OpenAI API                       | The compatible adapter uses Chat Completions; actual model window and multilingual accuracy depend on the approved model.                                                                                            | Text inference is usage-priced. OpenAI documents moderation as free, but SmartStudy did not verify card-free moderation-account eligibility.                    | Hosted requests require an approved account, matching provider and model consent, input and output moderation, and provider-specific review of retention and student requirements. [Pricing](https://developers.openai.com/api/docs/pricing) · [Moderation](https://platform.openai.com/docs/guides/moderation) · [Data controls](https://developers.openai.com/api/docs/guides/your-data)                                                                                                                                                                            |

Use Ollama for synthetic local development. Groq is the first candidate for a separate adult-only, synthetic cloud evaluation if account eligibility, zero-overage controls, the moderation arrangement, and data handling are confirmed. Cloudflare is a secondary candidate if a suitable card-free model, license, moderation, and retention policy can be approved. There is no verified $0 public student deployment option in this review.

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

The allowed models are `qwen2.5:1.5b` and `qwen2.5:7b`. The evaluation compares the previous 1.5B behavior with the updated 7B local preview. Both use synthetic prompts. Start with 1.5B on more constrained hardware. The assistant defaults to `AI_PROVIDER=disabled`. In this state, the rest of SmartStudy, conversation history, and saved drafts are still available. The test fixture can only run with `NODE_ENV=test`, is visibly labeled in the browser, and has no fallback relationship with the real provider.

| Setting                 | Default                                    |
| ----------------------- | ------------------------------------------ |
| `AI_PROVIDER`           | `disabled`                                 |
| `AI_MODEL`              | `qwen2.5:1.5b`                             |
| `AI_TIMEOUT_MS`         | 60,000, configurable from 1,000 to 120,000 |
| `AI_DAILY_LIMIT`        | 10 attempts per account per UTC day        |
| `AI_GLOBAL_DAILY_LIMIT` | 100 attempts across accounts per UTC day   |

The API pins requests to `http://127.0.0.1:11434/api/chat` without following redirects. Deploy the API and local model on the same host or network namespace. No provider key or student data belongs in frontend environment settings.

## Privacy and retention

Conversation access, searching, renaming, deletion, subject references, and saved notes use the signed-in account. Academic profile and recent study indicators are separate opt-ins. The model receives selected fields such as education level, course, semester, optional study goals, and selected subject name. Account identifiers, tokens, passwords, unrelated chats and mood records are excluded. The conversation context keeps up to six recent complete turns within a 4,800-byte aggregate history budget. Longer messages are clipped on Unicode character boundaries. Older context may be lost.

The composer can read a selected UTF-8 `.txt`, `.md`, or `.csv` file of up to 14 KB and 3,500 printable characters. The browser reads locally, and the API validates the extracted text. The original attachment and filename are not uploaded or stored. An explicitly selected saved note can supply up to 3,500 characters instead. Supplied materials are reference data. Model answers can quote them, so deleting a file or a note does not remove any excerpts already included in saved responses or drafts. PDFs, scanning and OCR are deferred. Uploaded code never runs.

Completed user and assistant turns are stored together. Deleting a conversation deletes its messages. Deleting a draft keeps any explicitly saved student work. Assistant usage retains request state and reported token counts without prompt text. Model output is rendered through a small Markdown subset implemented with escaped React text. It supports headings, emphasis, lists, inline code, fenced blocks with basic keyword highlighting, and simple tables. Links and provider HTML remain text. Math can be written in Unicode or plain notation. The assistant exposes no execution, browsing, SQL, or application mutation tools.

## Drafts and usage

Quiz drafts support multiple-choice questions, editable options, correct answers and explanations. Flashcard drafts support editable fronts and backs. Study plans have editable session descriptions, UTC start times and durations. Ollama supplies study activity suggestions, and SmartStudy assigns daily UTC slots, skipping known deadlines. Confirmation revalidates the selected items, subject and planner deadlines and saves them transactionally. Repeating a confirmation returns the existing saved identifiers.

Generation earns no XP. AI-generated quizzes and card decks use the existing grading and review engines, with V7 quiz and review XP disabled for generated material. Planner suggestions create tasks only after confirmation. Existing task XP rules continue to apply to completed planner tasks.

The assistant shortens conversation context before sending it. Prompts are capped at 2,400 characters, responses at 20,000 characters, and provider generation at 1,000 chat or 2,500 draft tokens. One pending generation per account and two across the app are enforced in PostgreSQL. Attempts consume quota even if they fail or are canceled. Stop-generation cancels the request. Ollama makes at most one retry on a pre-stream HTTP 502 or 503 within the original timeout. Hosted inference has no automatic retry or fallback. Local health uses a cached, prompt-free model-list probe. Hosted status is a short-lived observation of the last request outcome. Reported token counts are recorded when available, and failed or incomplete turns are not stored. The existing recommendation endpoint remains available to derive due cards, deadlines, and recent quiz results without a model request.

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

## Multilingual verification and grounded answers

Automatic mode uses explicit requested-language cues and recognizes Hindi and Punjabi script and common romanized Hindi patterns. Users can choose Hindi, Hinglish, Punjabi, English, Spanish, or French under **Tools and context**. Other languages use the model's own language matching. For simple standalone water-boiling and Python sequence lookups, the local assistant can give a bounded multilingual answer from a bundled fact. The normal boiling point is qualified by atmospheric pressure. Questions with extra conditions and applied reasoning still use inference. [NIST temperature reference](https://www.nist.gov/pml/owm/si-units-temperature) · [Python sequence types](https://docs.python.org/3/library/stdtypes.html#typesseq)

Run the evaluation against a dedicated local Ollama preview with `node scripts/assistant-multilingual-eval.mjs http://127.0.0.1:55494`. It records final response text, browser-independent API round trips, streamed chunk count, and lightweight checks. Review the text manually before concluding that a model is accurate, consistent in language, or safe. The verified facts are separated from model output when interpreting the scores. Rendered equations use a lazy MathML component with bounded parsing and an allowlist for elements and presentation attributes. Provider HTML and links remain text.

## Hosted safety and release gates

Hosted mode requires backend-only `AI_PROVIDER=compatible`, `AI_HOSTED_APPROVED=yes`, an allowlisted `AI_COMPATIBLE_BASE_URL`, `AI_COMPATIBLE_MODEL`, `AI_COMPATIBLE_KEY`, `AI_MODERATION_KEY`, and `AI_HOSTED_ACCOUNT_IDS`. The latter is an explicit staging allowlist for operator-verified adult evaluation accounts. It is not proof of legal eligibility by itself. The adapter only connects to the configured OpenAI or Groq endpoint and the fixed OpenAI moderation endpoint. It refuses redirects, bounds responses, and blocks inference if input classification fails. It buffers hosted output until the output check succeeds. Local Ollama still streams as tokens arrive.

Hosted processing requires explicit consent for the named inference and moderation vendors and the exact model. A destination change invalidates approval. There is no provider fallback. It excludes the academic profile, recent progress, saved notes, attachments, and planner generation. Messages and bounded recent conversation history go to inference and moderation when consent is granted. Recognizable key patterns are rejected. That detector cannot identify every credential or personal identifier. The API has no browser, shell, or mutation tools, and credentials never enter the prompt. System instructions separate data from instructions and support age-appropriate behavior, but model refusals and language quality are imperfect. Local development inference has no independent model-based moderation. Hosted risk review must cover age eligibility, safeguarding, privacy disclosures, false positives and negatives, retention, abuse reporting, and what happens when either provider is unavailable.

Keep `AI_PROVIDER=disabled` and `COMMUNITY_ENABLED=false` for the Render Free pilot. The pilot configuration rejects enabled providers. Keep Auto-Deploy off. Before approving any future public AI rollout, verify card-free and no-overage status on the selected accounts, complete a synthetic staging trial for English, Hindi, and Hinglish, review data handling and child safety with the service operator, and test rate limits, outage, cancellation, rollback, and monitoring. The model runs outside Render Free. The developer machine remains on loopback.

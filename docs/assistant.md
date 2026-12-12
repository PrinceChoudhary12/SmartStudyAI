# V8 AI Study Assistant

SmartStudy AI uses local Ollama. It accepts explain, doubt-solving, exam preparation and notes prompts, and generates quiz, flashcard and study plan drafts. The existing quiz, flashcard and planner modules own saved artifacts.

## Provider choice

| Provider      | Evaluation                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ollama local  | Selected. The chat API supports streaming, structured JSON and token counts. Local inference uses operator hardware and has no cloud inference bill or API key. Cloud capabilities can be disabled separately. [Chat API](https://docs.ollama.com/api/chat) · [Local privacy](https://docs.ollama.com/faq) · [Pricing](https://ollama.com/pricing)               |
| Google Gemini | Offers Flash-Lite models with separate free and paid limits and data treatment. The API additional terms exclude apps likely to be accessed by users under 18. [Terms](https://ai.google.dev/gemini-api/terms) · [Pricing](https://ai.google.dev/gemini-api/docs/pricing)                                                                                        |
| Groq          | Hosted chat API with model-specific pricing and quotas, an API key, and configurable data retention. It would require a separate student data policy. [Models and pricing](https://console.groq.com/docs/models) · [Limits](https://console.groq.com/docs/rate-limits) · [Data handling](https://console.groq.com/docs/your-data)                                |
| OpenAI        | Hosted text models with usage-based charges and documented data controls. Configuration would require a provider key and a separate review for a school audience. [Models](https://developers.openai.com/api/docs/models) · [Pricing](https://developers.openai.com/api/docs/pricing) · [Data controls](https://developers.openai.com/api/docs/guides/your-data) |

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

The composer can read a selected UTF-8 `.txt` file of up to 16 KB and 3,500 printable characters. The browser reads locally, and the API validates the extracted text. The original attachment and filename are not uploaded or stored. An explicitly selected saved note can supply up to 3,500 characters instead. Supplied materials are reference data. Model answers can quote them, so deleting a file or a note does not remove any excerpts already included in saved responses or drafts. PDFs, scanning and OCR are deferred. Uploaded code never runs.

Completed user and assistant turns are stored together. Deleting a conversation deletes its messages. Deleting a draft keeps any explicitly saved student work. Assistant usage retains request state and reported token counts without prompt text. Model output is rendered through a small Markdown subset implemented with escaped React text. It supports headings, emphasis, inline code, fenced blocks and simple tables. Links and provider HTML remain text. Math can be written in Unicode or plain notation. The assistant exposes no execution, browsing, SQL, or application mutation tools.

## Drafts and usage

Quiz drafts support multiple-choice questions, editable options, correct answers and explanations. Flashcard drafts support editable fronts and backs. Study plans have editable session descriptions, UTC start times and durations. Ollama supplies study activity suggestions, and SmartStudy assigns daily UTC slots, skipping known deadlines. Confirmation revalidates the selected items, subject and planner deadlines and saves them transactionally. Repeating a confirmation returns the existing saved identifiers.

Generation earns no XP. AI-generated quizzes and card decks use the existing grading and review engines, with V7 quiz and review XP disabled for generated material. Planner suggestions create tasks only after confirmation. Existing task XP rules continue to apply to completed planner tasks.

The assistant shortens conversation context before sending it. Prompts are capped at 2,400 characters, responses at 20,000 characters, and provider generation at 1,000 chat or 2,500 draft tokens. One pending generation per account and two across the app are enforced in PostgreSQL. Attempts consume quota even if they fail or are canceled. Stop-generation cancels the request. There are no automatic provider retries. Reported token counts are recorded when available, and failed or incomplete turns are not stored. A lightweight deterministic recommendation panel uses due cards, upcoming deadlines and recent quiz results without a model request.

## API

| Method and path                                     | Purpose                                            |
| --------------------------------------------------- | -------------------------------------------------- |
| `GET /api/assistant/status`                         | Provider mode, model and today's usage             |
| `GET/POST /api/assistant/conversations`             | Search and page owned conversations, or create one |
| `GET/PATCH/DELETE /api/assistant/conversations/:id` | Page messages, update title or subject, or delete  |
| `POST /api/assistant/conversations/:id/messages`    | Stream a turn as newline-delimited JSON            |
| `GET/POST /api/assistant/drafts`                    | Page private drafts or create a structured preview |
| `POST /api/assistant/drafts/:id/confirm`            | Validate and save selected edited items            |
| `DELETE /api/assistant/drafts/:id`                  | Remove the preview record                          |
| `GET /api/assistant/recommendations`                | Deterministic summaries from owned records         |

Apply `20261212170000_add_v8_assistant` through Prisma. It creates conversations, messages, drafts and usage records and adds provenance flags to quizzes and decks. Existing V7 records remain intact.

## Verification

The unit and API suites use a deterministic fixture or an injected transport. Playwright explicitly enables the labeled fixture on its local test server. These checks require a dedicated database ending in `_test`. The real-provider smoke test is separate from CI and uses synthetic student data only.

```sh
pnpm build
AI_PROVIDER=ollama AI_TIMEOUT_MS=120000 node scripts/assistant-smoke.mjs
```

The live script checks streaming, persistence, structured quiz, flashcard and planner previews, confirmation, and actual provider token counts. Review generated content before studying from it, especially for calculations and exam preparation.

# Lingyun Multi-Account Content Console

An internal operations console for running multiple social content accounts (Douyin, WeChat Channels, Xiaohongshu) from one place. Built as a standalone Next.js app with PostgreSQL as the system of record.

**Why it exists:** I run a small audio/video cable business and publish content across several accounts. Off-the-shelf no-code tools could not enforce the rules that actually matter, so I wrote the domain layer myself.

[中文说明](./README.md)

## What it does

**Accounts and publishing history**
- Brand groups contain platform accounts. Display names may collide across platforms; internal IDs and platform post IDs are what identify an account.
- One piece of content can have multiple versions and multiple publications. The same piece can go out on Douyin and WeChat Channels while keeping a single content ID.
- Import from CSV or `.xlsx`: upload, map headers, validate, preview, confirm. Failed rows are kept separate from successful rows, so one bad row never discards the whole sheet.
- Re-importing the same file does not duplicate posts. Matching is by platform post ID or normalized URL, never by fuzzy title merging.

**Metrics**
- Metrics are append-only. Blank means "not provided" and stays blank; it is never written as `0`. Database triggers reject updates or deletes of a snapshot.
- Lists and the overview filter by **publish date** in Asia/Shanghai (UTC+8), not by import time.

**Editorial pipeline (stage 2)**
- Intake inbox, topic library, copy versions, asset center, human final review, publish readiness.
- The system never auto-publishes, never logs into platforms, never scrapes, and never writes back to Feishu.

## Tech stack

- **Next.js 16** (App Router, React 19, Turbopack) + TypeScript
- **Prisma 6** + PostgreSQL
- **Tailwind CSS 4** + shadcn-style components
- **Auth**: `jose` JWT sessions, bcrypt password hashing
- **File parsing**: `exceljs`, `papaparse`, `iconv-lite` (GBK support)
- Docker Compose for reproducible deployment

## LLM integration — including Grok

Content generation is provider-agnostic. Five channels share one adapter layer; switching is an env change, not a code change.

| Provider | Protocol | Role |
| --- | --- | --- |
| DeepSeek | OpenAI-compatible | Primary Chinese long-form drafting |
| **Grok (xAI)** | **OpenAI-compatible** | **Second drafting channel, English drafts, structured breakdowns** |
| Ollama (local) | Native `/api/chat` | Classification, field extraction, offline fallback |
| OpenAI-compatible (generic) | OpenAI | Reserved for OpenAI and other compatible services |
| Gemini | OpenAI-compatible | Optional, only with a dedicated API key |

Grok is wired in through `lib/llm/config.ts` as a first-class provider:

```ts
{
  id: "grok",
  label: "Grok API (xAI)",
  role: "第二主写通道：长文改稿、结构化拆解、英文稿直出",
  envPrefix: "GROK",
  defaultBaseUrl: "https://api.x.ai/v1",
  defaultModel: "grok-4",
  requiresKey: true,
  protocol: "openai",
}
```

Configuration:

```bash
LLM_PROVIDER=grok          # make Grok the active channel
GROK_BASE_URL=https://api.x.ai/v1
GROK_API_KEY=your_key_here
GROK_MODEL=grok-4          # or any model your account can access
```

Because xAI's endpoint is OpenAI-compatible, the existing request builder, response parser, error classifier, and secret scrubbing all work unchanged. The code path is exercised by the provider test suite (`tests/llm.test.ts`).

Design notes that came out of real failures:
- Reasoning models must have thinking disabled for structured output, otherwise reasoning tokens consume the whole budget. For DeepSeek this is `thinking: {type: "disabled"}`; for Ollama it is `think: false` on the native endpoint.
- Keys are masked before ever reaching the browser; the client view type omits `apiKey` entirely.
- Upstream error bodies are scrubbed of secrets before being surfaced.

## Quick start

With Docker:

```bash
docker compose up --build
```

Then open <http://localhost:43123>. Demo login: `operator` / `lingyun-demo`.

Without Docker, you need Node 20+, a local PostgreSQL, and:

```bash
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

## Status

Working: account center, validated import, post list, append-only metric snapshots, inbox, topic library, copy versions, asset center, human review, multi-provider LLM probing with a per-provider health check page, Feishu read-only credential diagnostics.

Deliberately not implemented: platform auto-publishing (returns 501 by design — a human always publishes).

## Why not a no-code tool

The hard part was never the tables; it was these rules:

- Import must separate bad rows from good rows and survive partial failure.
- Re-import must be idempotent by platform post ID.
- Metrics must be append-only, and "not provided" must not collapse into `0`.
- Date filtering must follow the publisher's local calendar day.

In a no-code stack those rules live in plugin glue. Here they live in the import and snapshot code, and they are covered by tests.

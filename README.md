# karegar — Voice Catalog for Indian Artisans

**karegar** is a mobile-first web app that helps Indian artisans and home-based micro-sellers turn spoken product descriptions into buyer-ready English & bilingual catalog cards for WhatsApp and ONDC.

## Zero-Key Ready (Works Out of the Box)
**karegar runs 100% client-side with zero API keys required.**
- **Voice Input & Output:** Uses built-in browser `SpeechRecognition` and `speechSynthesis` APIs (with on-screen captions across `hi-IN`, `ta-IN`, `kn-IN`, `bn-IN`, and `en-IN`).
- **Rule-Based Normalisers & Extractor:** Deterministic Indian number parsing (`saade chaar hazaar`, `dedh`, `dhai`, `paune`, `sawa`), spelling normalisation, majority-language detection, conflict detection, and multi-turn slot filling.
- **Persistence & Sharing:** Saves listings locally in `localStorage` (`karegar_catalog`). Live WhatsApp sharing works immediately via `https://wa.me/?text=...` links, while ONDC support currently provides ONDC-ready retail item JSON formatting, preview, copy, and `.json` export (rather than live Beckn network / Seller Node Protocol order routing).

## Optional Gemini AI Enhancement
If you want LLM-assisted multilingual voice edits and extraction on top of the rule-based engine, you can optionally provide a free **Google AI Studio** key:

1. Copy `.env.example` to `.env` in the project root (or omit `.env` completely for zero-key rule-based mode):
   ```env
   VITE_GEMINI_API_KEY=your_google_ai_studio_key
   ```
2. `karegar` will send voice edit and extraction requests to `gemini-3.5-flash-lite` (`responseMimeType: "application/json"`).
3. If `VITE_GEMINI_API_KEY` is missing, or if a request times out, fails, or hits a rate limit, `karegar` silently falls back to the built-in rule-based `applyVoiceEdit` and `extractListingFromTranscript` pipeline with zero console errors.

## Quick Start with Docker (Zero-Key Ready)

Build and start the production container on port `3000` with a single command (no `.env` file required):

```bash
docker compose up --build
```

Then open `http://localhost:3000`.

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run lint
npm run build
```

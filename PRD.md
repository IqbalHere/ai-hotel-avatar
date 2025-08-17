

# PRD — Multilingual Tiffin-order AI Avatar (Gemini LLM) — Single-file (production-ready)

**Version:** 1.0
**Author:** Hussain (final deliverable for dev studio)
**Target:** Web (desktop/mobile), React + Three.js frontend, Node.js backend (serverless/containers), Azure-first (GCP mapping included).
**LLM:** **Gemini API (required)**

---

## 0. One-liner

Full-screen multilingual AI avatar (Telugu/Tamil/Hindi/English) that listens after an initial tap, accepts tiffin orders via voice, writes/updates a Google Sheet, and responds with synchronized TTS + lip-sync and captions.

---

## 1. Non-negotiables (must-have)

* Gemini API for intent extraction — **strict JSON-only output** (schema below).
* Single-tap user gesture to enable mic; continuous listen/response loop after that.
* Google Sheets as canonical order store (sheet ID configured via env).
* No secrets in repo — Key Vault / Secret Manager only.
* TLS (HTTPS/WSS) in all network paths.

---

## 2. Acceptance tests (hard pass/fail)

1. Tap → mic allowed → final transcript delivered within **1.5s** of end-of-utterance.
2. New-order voice -> row appended to Google Sheet within **<3s** for happy path.
3. “Mark my last order delivered” → sheet updated correctly.
4. Avatar TTS plays and lip-sync starts <**2s** after LLM result.
5. Demo functions on Chrome desktop/Android & Edge desktop.
6. All service account keys and LLM keys stored only in Azure Key Vault or GCP Secret Manager; no key in repo.

---

## 3. Primary user flows

1. Load page → overlay: “Tap anywhere to start” (single CTA).
2. Tap → `AudioContext.resume()` and `getUserMedia({ audio: true })` and open `wss://<backend>/ws/voice?session_id=<uuid>&avatar_token=<token>`.
3. Client streams audio frames to backend in frames (20–200ms). Backend relays to STT.
4. On VAD/end\_of\_utterance, backend sends final transcript to Gemini with strict extraction prompt.
5. Backend validates JSON -> writes/updates Google Sheet -> composes confirmation → TTS → stream to client.
6. Client plays audio, avatar lip-syncs using TTS timepoints; client resumes listening automatically after TTS finishes.

---

## 4. Architecture (concise)

**Frontend**: React + Three.js, Ready Player Me / GLTF model, Vite or CRA.
**Backend**: Node.js (Express + ws) serverless on Azure Functions or Cloud Run container.
**STT**: Azure Speech Services streaming (preferred) or Google Speech-to-Text.
**LLM**: Gemini API (requests from server).
**TTS**: Azure Neural TTS (SSML/timepoints) or equivalent.
**Store**: Google Sheets (Sheets API) — single sheet `Orders`.
**Secrets**: Azure Key Vault (primary), GCP Secret Manager mapping in appendix.
**Realtime**: `wss://` WebSocket connection for audio ± server events. Optional WebRTC datachannel for lower-latency binary stream.

---

## 5. Gemini LLM contract (MANDATORY)

**System prompt (server sends with each call):**

```
You are a tiffin-centre voice agent. The user may speak Telugu/Tamil/Hindi/English. Detect language and always reply in the same language.
Return ONLY valid JSON, no commentary or extra text, strictly matching the schema. If required fields are missing return intent "followup" with notes describing the missing fields and keep other fields null or empty arrays.
```

**Response schema (JSON only):**

```json
{
  "language": "<te|ta|hi|en>",
  "intent": "<new_order|update_order|status_query|greeting|cancel_order|smalltalk|followup|unknown>",
  "name": "<string|null>",
  "phone": "<string|null>",
  "items": [{"item":"<string>","qty":<int>}],
  "status": "<received|preparing|ready|delivered|null>",
  "notes":"<string|null>"
}
```

**Gemini call settings (recommend):** `temperature=0`, `max_tokens=512`, `stop` not required because JSON-only response is enforced by system instructions. Include 3–5 in-prompt examples (see appendix).

---

## 6. WebSocket protocol (exact)

**Open:** `wss://<HOST>/ws/voice?session_id=<uuid>&avatar_token=<token>&client_ts=<iso>`
**Client → Server (binary audio frames):** raw 16-bit PCM @16kHz (mono) OR Opus frames. Each binary frame prefixed with 8-byte header:

```
[seq (4 bytes uint32)][timestamp_ms (4 bytes uint32)]<binary audio>
```

**Client → Server (JSON text):**

```json
{ "type":"event", "event":"end_of_utterance" }
{ "type":"event", "event":"client_ping" }
```

**Server → Client (JSON text):**

* Partial transcript:

```json
{ "type":"transcript", "text":"...partial...", "final":false }
{ "type":"transcript", "text":"...final...", "final":true }
```

* LLM result:

```json
{ "type":"llm_result", "json": { /* the strict JSON schema */ } }
```

* TTS:
  Option A (recommended): return JSON with pre-signed URL

```json
{ "type":"tts_ready", "url":"https://<storage>/audio/<id>.wav", "format":"wav", "sample_rate":16000, "timepoints":[{"mark":"m1","time":123},{"mark":"m2","time":456}] }
```

Option B: stream binary audio frames with header `{"type":"tts_stream","format":"wav","sample_rate":16000}` then binary chunks.

* Status updates:

```json
{ "type":"status", "message":"order_saved", "order_id":"20250815-uuid" }
```

---

## 7. Google Sheet schema (tab name: `Orders`)

Row 1 = header; columns:

| Col | Field             | Format                                       |             |         |             |
| --- | ----------------- | -------------------------------------------- | ----------- | ------- | ----------- |
| A   | order\_id         | string e.g., `20250815-<uuid>`               |             |         |             |
| B   | created\_at       | ISO8601 UTC                                  |             |         |             |
| C   | customer\_name    | string                                       |             |         |             |
| D   | phone             | string                                       |             |         |             |
| E   | language          | \`te                                         | ta          | hi      | en\`        |
| F   | items\_json       | JSON string e.g. `[{"item":"idli","qty":2}]` |             |         |             |
| G   | quantities        | human readable                               |             |         |             |
| H   | status            | \`received                                   | preparing   | ready   | delivered\` |
| I   | eta\_minutes      | integer nullable                             |             |         |             |
| J   | notes             | string                                       |             |         |             |
| K   | last\_updated\_by | \`system                                     | user\_voice | admin\` |             |
| L   | last\_updated\_at | ISO8601                                      |             |         |             |

**Operations:** append new row for `new_order`. For updates, match by `order_id` if present, else find latest row for `phone` by `created_at`. Use optimistic locking: include `last_updated_at` when updating to avoid race conditions.

---

## 8. Backend endpoints (admin/health)

* `GET /healthz` → 200 OK with JSON `{status:"ok", time:"ISO"}`
* `POST /admin/update-status` (JWT protected) body `{order_id,status}` → updates sheet
* `GET /admin/orders?limit=20` → last N rows (admin UI)
* `POST /webhook/llm-callback` → optional (if using async LLM)

All admin endpoints require JWT with issuer `auth.example.com` or `ADMIN_API_KEY` header for demo.

---

## 9. Audio + STT specifics (implementation details)

* **Audio encoding:** prefer 16kHz PCM Int16 mono. If using Opus, use 48k/16k mapping and declare format to server.
* **Frame size:** send \~40–200ms audio frames; include seq & timestamp.
* **VAD:** client-side VAD to detect end\_of\_utterance OR server-side VAD via STT provider. Send explicit `end_of_utterance` event to backend.
* **STT mode:** use streaming mode to obtain partial transcripts quickly. Emit partial transcripts back to client as they arrive.
* **Retry/backoff:** on transient STT errors, retry 3x with exponential backoff (500ms, 1s, 2s). If STT unavailable, fall back to local client-recorded buffer and typed fallback.

---

## 10. LLM → business logic mapping

* If intent=`new_order` → generate `order_id`, append sheet, reply confirmation text in same language.
* If intent=`update_order` → locate order → apply change → reply confirmation.
* If intent=`status_query` → read latest order by phone/order\_id → respond with status.
* If intent=`followup` → ask concise follow-up question for missing field(s) (language-specific). Do not write to sheet until required fields are present.
* If `smalltalk` or `greeting` → respond via TTS, do not write.

---

## 11. TTS + lip-sync

* Use Azure Neural TTS SSML with `<mark>`/timepoints feature to get precise timestamps. Map these timepoints to viseme blendshape timeline.
* If timepoints unavailable, derive mouth motion from audio amplitude envelope as fallback.
* TTS audio format: 16kHz/24-bit WAV or Opus. Use streaming whenever possible for <2s start time.

---

## 12. Reliability, rate limits & quotas

* **Sheets API:** implement local retry queue: store failed writes in memory (or Redis) and retry up to 3 times spaced (10s, 30s, 60s). After 3 failures notify client and admin.
* **LLM:** enforce per-session rate limit and global QPS; use backpressure to avoid large concurrent LLM calls.
* **Session limits:** cap to 2 active sessions per IP for demo, scale later.
* **Idempotency:** include `client_msg_id` with new-order operations to prevent double-writes on reconnects.

---

## 13. Security

* Keys in Azure Key Vault. Functions access via Managed Identity.
* Google SA with minimal permissions (share sheet only with SA email). Use `roles/drive.file` or Sheets-only scope.
* Transport: TLS everywhere; HSTS.
* Logging: mask PII (phone numbers) in logs; redact transcripts in production unless `DEBUG=true`. Store transcripts only on explicit opt-in.

---

## 14. Monitoring & alerts

**Metrics to capture (names suggested):**

* `stt.latency_ms` (histogram)
* `llm.latency_ms` (histogram)
* `tts.latency_ms` (histogram)
* `sheet.append.success` / `sheet.append.failure` (counter)
* `active.sessions` (gauge)
  **Alerts:** `sheet.append.failure` > 5% in 5m, `llm.latency_ms` 95p > 3s, `error.rate` > 2% -> slack/email.

---

## 15. Deployment & infra notes

**Azure-first (recommended):**

* Frontend: Azure Static Web Apps or Vercel.
* Backend: Azure Functions (Linux, Node.js) behind Application Gateway; Key Vault integration. Optionally host container on Azure Container Apps / Cloud Run for heavier loads.
* Storage for TTS: Azure Blob Storage with pre-signed SAS tokens (short TTL).
* Observability: Azure Application Insights.

**GCP mapping (if studio prefers Firebase/GCP):**

* Frontend: Firebase Hosting.
* Backend: Cloud Functions or Cloud Run.
* Secrets: GCP Secret Manager.
* Observability: Cloud Logging / Monitoring.

---

## 16. CI/CD (example)

* GitHub Actions: `on: push` to `main` -> run `lint`, `unit tests`, `build`, `deploy`.
* Use separate `env` for `staging` and `production`. Bind Key Vault/Secret Manager via deployment pipeline. Do not commit `.env`.

---

## 17. Deliverables (exact)

1. Live demo URL (frontend) + WS URL + backend API URL.
2. Git repo with `frontend/`, `backend/`, `infra/`, `docs/`.
3. `.env.example` (no secrets) listing exact env var names.
4. `README.md` with local dev steps and deployment.
5. Terraform/ARM or `infra/` deployment scripts + step-by-step deploy doc.
6. 14-day bug-fix warranty after delivery.
7. Unit tests for LLM parsing and sheet writes. Integration test for WS flow.

---

## 18. Env variables (exact names to include in `.env.example`)

```
# Backend
PORT=8080
ENV=production
SESSION_SECRET=<random>
GOOGLE_SHEETS_ID=<sheet_id>
GOOGLE_SERVICE_ACCOUNT_JSON_PATH=/secrets/google-sa.json
LLM_PROVIDER=gemini
GEMINI_API_KEY=<gemini_key>
GEMINI_API_ENDPOINT=<gemini_endpoint> # if needed
AZURE_SPEECH_KEY=<azure_speech_key>
AZURE_SPEECH_REGION=<region>
AZURE_TTS_KEY=<azure_tts_key>
AZURE_TTS_REGION=<region>
AVATAR_PROVIDER=readyplayerme|did
AVATAR_TOKEN=<avatar_token>
ADMIN_API_KEY=<admin_key>
KEY_VAULT_URI=<https://...>
```

---

## 19. Testing — unit & manual acceptance (explicit)

**Unit tests (must):**

* Gemini prompt tests: given sample utterances (EN/HI/TA/TE) assert exact JSON schema + correct mapping.
* Sheet mock tests: ensure append/update idempotency and conflict handling.
* WS tests: simulate audio frames sequences and `end_of_utterance`.

**Manual acceptance tests (step-by-step):**

1. **Happy path:** English: “Hussain, two idli and one dosa, takeaway.” → transcript → sheet row created → avatar confirms in English.
2. **Language test:** Telugu spoken order → avatar reply in Telugu; sheet `language`=`te`.
3. **Update:** “Change my last order idli to 3” → sheet updated.
4. **Timeout & reconnection:** disconnect network mid-request and reconnect; session recovers and continues.
5. **Secrets check:** ensure no secret values in repo and Key Vault access works.

---

## 20. Edge cases & failure modes (explicit handling)

* **Invalid JSON from LLM:** server-side schema validator rejects → log (masked) + run fallback prompt to request minimal clarifying question to user → do not write to sheet.
* **Sheets rate limit / error:** queue write; retry 3 times; on persistent fail send apology + typed fallback.
* **Mic denied:** show large overlay with troubleshooting steps and typed input fallback.
* **Duplicate writes:** use `client_msg_id` and `order_id` checks to prevent double-appends.

---

## 21. Implementation notes for developers (deep)

* **Audio framing:** client uses Web Audio API → `ScriptProcessorNode` or `AudioWorklet` to chunk and encode PCM; include seq + timestamp headers in binary frames.
* **Server STT bridge:** server will translate WebSocket frames → STT provider streaming API, track partial transcripts, and forward to client for live captions.
* **LLM prompt engineering:** keep `temperature=0` for deterministic JSON extraction; include 6 few-shot examples covering languages & edge cases.
* **Schema validation:** use JSON Schema on server with strict types; fail fast.
* **Atomic sheet operations:** use Sheets `batchUpdate` or `append` with unique `order_id`; keep `last_updated_at` UTC to help reconcile.
* **Viseme mapping:** supply a viseme table mapping SSML mark/timepoints to Ready Player Me blendshapes; include small latency compensation (40–60ms) for perceived sync.

---

## 22. Sample prompt examples (include in implementation)

**Example user utterance (Hindi):**
`"Hussain ke liye do idli aur ek dosa, take away."`
**Expected Gemini JSON:** (unit test)

```json
{
  "language":"hi",
  "intent":"new_order",
  "name":"Hussain",
  "phone":null,
  "items":[{"item":"idli","qty":2},{"item":"dosa","qty":1}],
  "status":"received",
  "notes":null
}
```

**Example followup case:** user says “I want two” (ambiguous) → Gemini returns:

```json
{
  "language":"en",
  "intent":"followup",
  "name":null,
  "phone":null,
  "items":[],
  "status":null,
  "notes":"missing item name and context - ask 'Which item do you want two of?'"
}
```

---

## 23. Quick-fire developer checklist (deliverable minimum)

* [ ] Frontend streaming audio → backend WS implemented and works in Chrome.
* [ ] STT streaming integrated with partial transcripts forwarded to client.
* [ ] Gemini extraction integrated with strict JSON validation.
* [ ] Google Sheets append/update working with sample sheet ID.
* [ ] Azure Key Vault integration for secrets.
* [ ] TTS produces timepoints; lip-sync maps to avatar.
* [ ] CI/CD configured; `main` deploys to staging; `prod` gated.
* [ ] Docs: `README.md`, `infra/`, `acceptance_tests.md`.

---

## 24. Timeline (realistic, 2–3 devs)

* Week 0: PRD sign-off, sheet & service account setup.
* Week 1: Backend STT + Gemini integration + unit tests.
* Week 2: Frontend audio capture + streaming + basic avatar.
* Week 3: TTS + lip-sync + captioning + admin UI.
* Week 4: E2E testing, hardening, deployment, docs, handoff.

---

## 25. Appendix — quick mapping to Firebase/GCP (if studio refuses Azure)

* Static site → Firebase Hosting.
* Backend → Cloud Functions (Node) or Cloud Run (container).
* Secrets → Secret Manager.
* TTS → Google Cloud TTS (or continue Azure TTS if prefer).
* STT → Google Speech-to-Text (if replacing Azure STT).

---

### Final note — be strict with the LLM contract

Tell Claude 4 (or your devs): **enforce JSON-only output from Gemini** using system message + 6 few-shot examples. Validate server-side, and never write to sheet unless `intent` is `new_order` or `update_order` and required fields are present.


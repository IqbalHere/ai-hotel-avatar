<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:6C63FF,50:A855F7,100:EC4899&height=220&section=header&text=AI%20Hotel%20Avatar&fontSize=50&fontColor=FFFFFF&fontAlignY=35&desc=Voice-first%20Multilingual%20Ordering%20Assistant&descSize=20&descAlignY=55&animation=fadeIn" width="100%" />
</div>

<div align="center">
  <img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite&logoColor=white" />
  <img src="https://img.shields.io/badge/Express-4-000000?style=for-the-badge&logo=express&logoColor=white" />
  <img src="https://img.shields.io/badge/Gemini-LLM-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" />
  <img src="https://img.shields.io/badge/Google%20Sheets-API-34A853?style=for-the-badge&logo=googlesheets&logoColor=white" />
  <img src="https://img.shields.io/badge/Three.js-3D-000000?style=for-the-badge&logo=threedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" />
</div>

<p align="center"><strong>Production-oriented voice ordering assistant with multilingual speech flow, LLM intent extraction, avatar UI, and Google Sheets order persistence.</strong></p>

<p align="center">
  🚀 <a href="#-quick-start">Quick Start</a> •
  📖 <a href="#-architecture">Docs</a> •
  🔧 <a href="#-configuration">Config</a> •
  🤝 <a href="#-contributing">Contributing</a>
</p>

## ✨ Why AI Hotel Avatar?

<table>
  <tr><td>🗣️</td><td><strong>Multilingual Voice Input</strong> — Uses browser Web Speech API for English, Hindi, Tamil, and Telugu speech capture.</td></tr>
  <tr><td>🧠</td><td><strong>Structured LLM Intent Parsing</strong> — Gemini prompts and schema validation convert transcripts into strict order intents.</td></tr>
  <tr><td>📊</td><td><strong>Google Sheets Order Ledger</strong> — Creates and updates orders in a connected spreadsheet with validation and retries.</td></tr>
  <tr><td>🧍</td><td><strong>Avatar-based UX</strong> — Supports Ready Player Me, Three.js fallback, and SVG avatar modes with speaking state feedback.</td></tr>
  <tr><td>🛡️</td><td><strong>Operational Safety</strong> — Includes Helmet, CORS controls, rate-limit/slow-down middleware, health probes, and admin-protected routes.</td></tr>
</table>

## 🏗️ Architecture

```mermaid
graph LR
    A[🎤 Browser Speech Input] --> B[⚛️ React + Vite Frontend]
    B --> C[🚀 Express API /api/process]
    C --> D[🧠 Gemini Intent Extraction]
    C --> E[📊 Google Sheets Service]
    C --> F[🔊 TTS Reply]
    F --> B

    style A fill:#6C63FF,color:#fff,stroke:#fff,stroke-width:1px
    style B fill:#A855F7,color:#fff,stroke:#fff,stroke-width:1px
    style C fill:#F59E0B,color:#fff,stroke:#fff,stroke-width:1px
    style D fill:#10B981,color:#fff,stroke:#fff,stroke-width:1px
    style E fill:#EF4444,color:#fff,stroke:#fff,stroke-width:1px
```

> [!IMPORTANT]
> The backend validates environment variables at startup and validates LLM/order payloads before writing to Sheets.

## 📦 Prerequisites

| Requirement | Version / Notes |
|---|---|
| <img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" /> | Required for frontend and backend |
| <img src="https://img.shields.io/badge/npm-8%2B-CB3837?style=for-the-badge&logo=npm&logoColor=white" /> | Package manager |
| <img src="https://img.shields.io/badge/Google%20Cloud-Service%20Account-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white" /> | Required for Sheets API access |
| <img src="https://img.shields.io/badge/Gemini-API%20Key-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" /> | Required for LLM intent extraction |
| <img src="https://img.shields.io/badge/Browser-Web%20Speech%20API-FF9800?style=for-the-badge&logo=googlechrome&logoColor=white" /> | Needed for in-browser speech flow |

## 🚀 Quick Start

### 1️⃣ Clone
```bash
git clone https://github.com/IqbalHere/ai-hotel-avatar.git
cd ai-hotel-avatar
```

### 2️⃣ Install dependencies
```bash
cd backend && npm install
cd ../frontend && npm install
```

### 3️⃣ Configure environment

<details>
<summary>macOS / Linux</summary>

```bash
cp /home/runner/work/ai-hotel-avatar/ai-hotel-avatar/backend/.env.example /home/runner/work/ai-hotel-avatar/ai-hotel-avatar/backend/.env
cp /home/runner/work/ai-hotel-avatar/ai-hotel-avatar/frontend/.env.example /home/runner/work/ai-hotel-avatar/ai-hotel-avatar/frontend/.env
```

</details>

<details>
<summary>Windows (PowerShell)</summary>

```powershell
Copy-Item "/home/runner/work/ai-hotel-avatar/ai-hotel-avatar/backend/.env.example" "/home/runner/work/ai-hotel-avatar/ai-hotel-avatar/backend/.env"
Copy-Item "/home/runner/work/ai-hotel-avatar/ai-hotel-avatar/frontend/.env.example" "/home/runner/work/ai-hotel-avatar/ai-hotel-avatar/frontend/.env"
```

</details>

### 4️⃣ Run services
```bash
# terminal 1
cd backend && npm run dev

# terminal 2
cd frontend && npm run dev
```

### 5️⃣ Open app
Go to `http://localhost:5173` and allow microphone access.

> [!TIP]
> Keep backend on `8081` (or your configured `PORT`) and frontend on Vite default `5173` for local parity.

## 🔧 Configuration

| Variable | Required | Description |
|---|---|---|
| `PORT` | ✅ | Backend API port |
| `NODE_ENV` | ✅ | Runtime mode (`development`, `production`, `test`) |
| `SESSION_SECRET` | ✅ | Session/security secret |
| `GOOGLE_SHEETS_ID` | ✅ | Target spreadsheet ID for order persistence |
| `GOOGLE_SERVICE_ACCOUNT_JSON_PATH` | ✅ | Service account credentials file path |
| `LLM_PROVIDER` | ✅ | `gemini` or `azure_openai` |
| `GEMINI_API_KEY` | ✅ (when `LLM_PROVIDER=gemini`) | Gemini API key |
| `GEMINI_API_ENDPOINT` | ✅ (when `LLM_PROVIDER=gemini`) | Gemini endpoint |
| `ADMIN_API_KEY` | ✅ | Protects `/admin/*` routes via header key |
| `AZURE_TTS_KEY` / `AZURE_TTS_REGION` | ❌ | Optional server-side TTS |
| `VITE_BACKEND_API_URL` | ❌ | Frontend override for backend base URL |
| `VITE_BACKEND_WS_URL` | ❌ | Frontend override for WebSocket URL |

> [!NOTE]
> Never commit real credentials. Keep secrets in local/private `.env` files and service-account JSON outside version control.

## 📚 API / Tool Reference

### `POST /api/process`

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `session_id` | `string` | ❌ | generated request ID | Session correlation ID |
| `transcript` | `string` | ✅ | — | User utterance text |
| `client_lang` | `string` | ❌ | `null` | Client language hint (e.g., `en-IN`) |
| `client_msg_id` | `string` | ❌ | `null` | Client message correlation ID |

Example response:

```json
{
  "ok": true,
  "llm_json": {
    "language": "en",
    "intent": "new_order",
    "name": "Ravi",
    "phone": "+911234567890",
    "items": [{ "item": "veg thali", "qty": 2 }],
    "status": null,
    "notes": null
  },
  "reply_text": "Thank you! I received your order: 2 veg thali.",
  "order_id": "2026-07-11-<request-id>",
  "client_msg_id": null,
  "sheets_url": "https://docs.google.com/spreadsheets/d/<sheet-id>/edit"
}
```

## 🛡️ Error Handling

| Scenario | Behavior |
|---|---|
| 🧾 Missing `transcript` | Returns `400` with `transcript required` |
| 🤖 LLM parse/extraction failure | Falls back to follow-up response and safe defaults |
| 📊 Sheets unavailable | Returns `500` with `processing_failed` |
| 🔐 Missing/invalid admin key | Returns `401` on `/admin/*` routes |
| ⚠️ Critical dependency degraded | Health endpoints return `degraded` / `503` where appropriate |

## 🧰 Development

### Backend
```bash
cd backend
npm run dev
npm run lint
npm run test
```

### Frontend
```bash
cd frontend
npm run dev
npm run lint
npm run test
npm run build
```

### Project structure
```text
📦 ai-hotel-avatar
├── 📁 backend
│   ├── 📄 package.json
│   └── 📁 src
│       ├── 📁 routes
│       ├── 📁 services
│       ├── 📁 utils
│       └── 📄 server.js
├── 📁 frontend
│   ├── 📄 package.json
│   ├── ⚙️ vite.config.js
│   └── 📁 src
│       ├── 📁 components
│       ├── 📁 services
│       ├── 📄 App.jsx
│       └── 📄 speech.js
└── 📄 README.md
```

## 🛠️ Tech Stack

<div align="center">

| Stack | Role |
|---|---|
| <img src="https://img.shields.io/badge/React-61DAFB?style=for-the-badge&logo=react&logoColor=black" height="28" /> | Frontend UI |
| <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" height="28" /> | Frontend tooling + dev server |
| <img src="https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white" height="28" /> | Backend API layer |
| <img src="https://img.shields.io/badge/Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" height="28" /> | Intent extraction / LLM parsing |
| <img src="https://img.shields.io/badge/Google%20Sheets-34A853?style=for-the-badge&logo=googlesheets&logoColor=white" height="28" /> | Order storage |
| <img src="https://img.shields.io/badge/WebSocket-010101?style=for-the-badge&logo=socketdotio&logoColor=white" height="28" /> | Realtime backend channel |
| <img src="https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white" height="28" /> | 3D avatar rendering path |

</div>

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/your-change`)
3. Commit your changes (`git commit -m "feat: describe change"`)
4. Push your branch (`git push origin feat/your-change`)
5. Open a Pull Request

## 📄 License

This project is licensed under **MIT**. See [LICENSE](./LICENSE).

<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:6C63FF,50:A855F7,100:EC4899&height=120&section=footer" width="100%" />

  Built with ❤️ by <a href="https://github.com/IqbalHere">Iqbal</a>

  <br/>

  <img src="https://img.shields.io/github/stars/IqbalHere/ai-hotel-avatar?style=social" />
  <img src="https://img.shields.io/github/forks/IqbalHere/ai-hotel-avatar?style=social" />
  <img src="https://img.shields.io/github/issues/IqbalHere/ai-hotel-avatar?style=social" />

  <br/>
  ⭐ Star this repo if you found it useful! ⭐
</div>

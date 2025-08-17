## AI Hotel Avatar

Voice-first, multilingual ordering assistant with a 3D avatar, Gemini LLM, and Google Sheets order logging. Runs locally with a React + Vite frontend and a Node/Express backend.

## Features
- Multilingual speech in the browser (Web Speech API) and TTS response
- Gemini-based intent extraction with strict JSON handling
- Orders written to Google Sheets (service account)
- 3D avatar (Ready Player Me or Three.js fallback)
- Health endpoints, structured logging, and simple admin routes

## Architecture
- Frontend: React + Vite, Web Speech API, optional Three.js/RPM avatar
- Backend: Node/Express REST + WebSocket, Sheets + LLM services

## Prerequisites
- Node.js 18+
- Google service account JSON for Sheets (not committed)
- Gemini API key
- Optional: Azure keys for TTS, Ready Player Me model URL/token

## Setup
1) Install deps
	- backend: npm install
	- frontend: npm install

2) Configure environment
	- Create backend `.env` from `.env.example` and set keys
	- Create frontend `.env` for Vite values if needed
	- Place Google service account JSON under `backend/secrets/` (ignored by git)

3) Run locally
	- Backend: npm run dev (port 8081)
	- Frontend: npm run dev (port 5173, proxy to backend)

Open http://localhost:5173 and allow microphone.

## Env and secrets
Do NOT commit secrets. This repo includes a `.gitignore` to ignore:
- .env files (root, backend, frontend)
- backend/secrets/* (service account JSON)
- certs/keys

## Health/checks
- GET /healthz (backend)
- GET /ready, /live

## Deployment
- Build frontend: npm run build in frontend
- Serve backend (set production env vars via your platform)

## Troubleshooting
- If you see Web Speech ending quickly, ensure mic permission is granted
- If Google Sheets writes fail, verify service account access and Sheet ID
- For avatar issues, fall back to SVG/Three mode

## License
MIT

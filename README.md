# Thunai (துணை) — Tamil AI Companion & Digital Safety Partner

Thunai is a voice-first, mobile-friendly Tamil & Tanglish AI companion built for older adults in Tamil Nadu. It combines warm everyday companionship with an independent deterministic **Safety Guard** that helps seniors recognise digital-arrest and phone-impersonation warning signs, reach trusted family members with explicit consent, and call India's **1930** cybercrime helpline immediately if money was transferred.

> **Core safety principle:** *Sarvam AI understands and converses. The independent Safety Guard protects. Family and 1930 support.*

---

## 1. Overview

Older adults frequently experience everyday loneliness and are disproportionately targeted by "digital arrest" phone/video scams (callers impersonating police, CBI, customs, courts, or bank officials and demanding secrecy, OTPs, or "safe account" transfers).

Thunai provides:
- **Everyday Tamil/Tanglish companionship** powered by **Sarvam-105B Conversations** (`sarvam-105b-conversations`), plus a full **ScriptedCompanion** fallback when no API key is configured.
- **Code-mixed Tamil/Tanglish voice input** powered by **Sarvam Saaras v4** (`saaras:v4`, `ta-IN`, `codemix` mode), with automatic fallback to browser `SpeechRecognition` and large tap-to-type controls.
- **Deterministic Safety Guard** that runs on every transcript independently of the LLM and uses monotonic risk merging (`mergeRisk`) so an LLM can raise risk (`none` → `possible` → `high`) but **can never downgrade** a Safety Guard warning or declare a suspicious call "safe".

---

## 2. Architecture Diagram

```mermaid
flowchart TD
    Judge["Senior User / Judge Browser<br/>(Mobile, Tablet, Laptop over HTTPS)"]
    Express["Node.js + Express Single-Origin Server<br/>(Serves React Build + /api/*)"]
    Guard["Independent Deterministic Safety Guard<br/>(Normalizer + Context/Negation + Monotonic Merge)"]
    Scripted["ScriptedCompanion<br/>(No-Key Fallback)"]
    Saaras["Sarvam Saaras v4 STT<br/>POST https://api.sarvam.ai/speech-to-text"]
    SarvamLLM["Sarvam-105B Conversations<br/>POST https://api.sarvam.ai/v1/chat/completions"]
    Family["Explicit Consent Actions<br/>(wa.me / sms: / tel: / tel:1930)"]

    Judge -->|"1. Explicit Mic Tap + Consent<br/>Multipart Blob (<=15s) -> POST /api/transcribe"| Express
    Express -->|"api-subscription-key (Server-Only)"| Saaras
    Saaras -->|"Tamil / Tanglish Transcript"| Express
    Express -->|"Safe JSON Transcript"| Judge

    Judge -->|"2. Transcript -> Normalizer -> Safety Guard"| Guard
    Judge -->|"3. Recent Text Window -> POST /api/chat"| Express
    Express -->|"If SARVAM_API_KEY set"| SarvamLLM
    Express -.->|"503 key_not_set -> Browser Fallback"| Scripted
    SarvamLLM -->|"Validated JSON Reply"| Express
    Express --> Judge

    Guard -->|"Monotonic mergeRisk(guardRisk, llmRisk)"| Family
```

---

## 3. Features

- **Voice-First Elderly UX**: Large Tamil/English primary button (`பேச தொடங்கு`), live status badges (`Ready to listen`, `Recording`, `Processing voice`, `Transcript received`, `Thunai is thinking`, `Response ready`, `Voice unavailable`, `Text input available`), visible **Stop & send** and **Cancel** recording controls, and always-available text input.
- **Sarvam Saaras v4 Speech-to-Text**: Captures short in-memory audio clips (up to 15 seconds) via `MediaRecorder` only after explicit user consent and button press, uploads to `/api/transcribe`, and transcribes Tamil, Tanglish, and Tamil-English code-mixed speech.
- **Sarvam-105B Conversations Companion**: Warm, short, natural Tamil/Tanglish everyday conversations (meals, rest, mood, daily life) as well as calm guidance when suspicious calls are mentioned.
- **Independent Safety Guard**:
  - Covers five scam signal categories: fake authority (police/CBI/court/customs/bank), arrest/case threats, secrecy instructions, money/OTP/safe-account demands, and pressure to stay on video calls.
  - Handles English, Tanglish, and Tamil script negation plus harmless context filtering (e.g., TV news mentions or protective family advice like *"never share OTP with anyone"*).
  - Monotonic risk merging guarantees the LLM can never lower or dismiss a Safety Guard warning.
- **Consent-First Family & 1930 Protection**:
  - Stores only parent name and one trusted contact (`localStorage` key `thunai-parent-contact-v1`).
  - Prefilled WhatsApp (`https://wa.me/...`) and SMS (`sms:+...`) links open **only** after fresh explicit user confirmation; the user manually presses Send.
  - Confirmed financial transfer escalates immediately to `HIGH WARNING` and elevates **Call 1930 first** (`tel:1930`).
- **True No-Key Mode**: Starts cleanly without any `.env` or secret keys using `ScriptedCompanion` + browser speech / tap-to-type fallback.

---

## 4. Technology Stack

- **Frontend**: React 18, Vite 5, vanilla accessible CSS (mobile-first, 320px–desktop responsive).
- **Backend**: Node.js (v20+ / v24), Express 4, native Web `fetch` / `FormData` / `Blob` (zero disk temp files).
- **Voice & Conversational AI**: Sarvam AI — **Saaras v4** (`saaras:v4`) & **Sarvam-105B Conversations** (`sarvam-105b-conversations`).
- **Testing**: Vitest 2 (unit, safety, companion, multipart STT, LLM proxy, security header, and single-origin deployment tests).
- **Deployment**: Multi-stage root `Dockerfile`, `docker-compose.yml`, and Render Blueprint (`render.yaml`).

---

## 5. Sarvam Saaras v4 Setup (Speech-to-Text)

1. Create or sign in to your Sarvam AI account and copy your API subscription key.
2. Thunai's backend calls `POST https://api.sarvam.ai/speech-to-text` using `multipart/form-data` and the `api-subscription-key` header with:
   - `model=saaras:v4`
   - `language_code=ta-IN`
   - `mode=codemix`
3. Browser audio is recorded in memory for at most `SARVAM_STT_MAX_SECONDS` (`15` seconds), validated for MIME type (`audio/webm`, `audio/ogg`, `audio/wav`, `audio/mp4`, `audio/mpeg`, `audio/aac`, `audio/flac`), byte size, and duration, and never written to disk.
4. Before the first cloud voice upload in a session, Thunai shows a clear Tamil + English privacy consent dialog, and provides a **Stop using voice input** button at all times.

---

## 6. Sarvam-105B Conversations Setup (LLM Companion)

1. Thunai uses the **same** `SARVAM_API_KEY` server-side variable for `POST https://api.sarvam.ai/v1/chat/completions` with header `api-subscription-key`.
2. Default model: `sarvam-105b-conversations` (`SARVAM_LLM_MODEL`), `SARVAM_LLM_API_VERSION=v1`.
3. Only the most recent session message window (up to 10 messages) is sent. Every model reply is validated against strict JSON schema (`reply`, `risk`, `reasons`, `next_question`) and checked to block unsafe reassurance (such as calling a suspicious caller "safe" or "legitimate").
4. STT and LLM readiness are tracked independently on `GET /api/health` (`sttConfigured` and `llmConfigured`).

---

## 7. Environment Variables

Copy `.env.example` to `.env` for local secret configuration (never commit `.env`):

```env
NODE_ENV=development
PORT=3001

SARVAM_API_KEY=

SARVAM_STT_MODEL=saaras:v4
SARVAM_STT_LANGUAGE=ta-IN
SARVAM_STT_MODE=codemix
SARVAM_STT_MAX_SECONDS=15

SARVAM_LLM_MODEL=sarvam-105b-conversations
SARVAM_LLM_API_VERSION=v1
```

**Security rules:**
- Never place `SARVAM_API_KEY` in any `VITE_*` variable or frontend file.
- `.env` and `.env.*` (except `.env.example`) are excluded by both `.gitignore` and `.dockerignore`.

---

## 8. Local Windows Setup (PowerShell)

### Option A — Single-Origin Production Mode on Windows (Matches Cloud Deployment)

Run in **Windows PowerShell**:

```powershell
# 1. Install dependencies
cd D:\thunai\api
npm install

cd D:\thunai\web
npm install

# 2. Build the React frontend into D:\thunai\web\dist
npm run build

# 3. (Optional) Configure Sarvam API key in D:\thunai\.env
# Copy-Item D:\thunai\.env.example D:\thunai\.env
# notepad D:\thunai\.env

# 4. Start the Express server (serves both frontend + /api/* on port 3001)
cd D:\thunai\api
npm start
```

Open **http://localhost:3001**.

### Option B — Two-Terminal Hot-Reload Development Mode (PowerShell)

**PowerShell Terminal 1 (Backend API on port 3001):**
```powershell
cd D:\thunai\api
npm install
npm start
```

**PowerShell Terminal 2 (Vite Dev Server on port 5173, proxies `/api` to `localhost:3001`):**
```powershell
cd D:\thunai\web
npm install
npm run dev
```

Open **http://localhost:5173**.

### Run Automated Tests (PowerShell)
```powershell
cd D:\thunai\web
npm run build
npm test
```

---

## 9. Docker Compose Setup

Requirements: Docker Desktop (with Docker Compose v2) running.

```powershell
cd D:\thunai
docker compose up --build
```

Open **http://localhost:8080**.

Stop containers:
```powershell
docker compose down
```

- **Without `.env` / without keys**: Both `api` and `web` containers build and start cleanly; `GET /api/health` returns HTTP `200` with `sttConfigured: false, llmConfigured: false`.
- **With `.env` containing `SARVAM_API_KEY`**: Both Saaras v4 STT (`/api/transcribe`) and Sarvam-105B Conversations (`/api/chat`) activate automatically.

---

## 10. No-Key Demo Mode

When `SARVAM_API_KEY` is blank or unset:
- Main Thunai screen loads immediately with **Scripted companion mode** clearly badged.
- `GET /api/health` returns `200 OK`:
  ```json
  {
    "ok": true,
    "status": "ok",
    "provider": "sarvam",
    "configured": false,
    "sttConfigured": false,
    "llmConfigured": false
  }
  ```
- `POST /api/transcribe` returns `503 {"error":"stt_key_not_set"}` and `POST /api/chat` returns `503 {"error":"key_not_set"}` without crashing the UI.
- Users can complete the full daily check-in, Safety Guard assessment, family setup, consent flow, and 1930 emergency guidance via browser speech recognition or tap-to-type input.

---

## 11. Public Render Deployment Instructions

Thunai includes a root multi-stage [Dockerfile](./Dockerfile) and Render Blueprint [render.yaml](./render.yaml) that serve the React UI and `/api/*` from a **single public HTTPS origin** (required for browser microphone permissions on remote devices).

### Steps to Deploy on Render

1. **Push your repository to GitHub** (verify `.env` is **not** staged with `git status`):
   ```powershell
   cd D:\thunai
   git init
   git add .
   git commit -m "Upgrade Thunai with Sarvam Saaras v4, Sarvam-105B, and single-origin Docker deployment"
   git branch -M main
   git remote add origin https://github.com/sakthimanoj0706/thunaiai.git
   git push -u origin main
   ```
2. **Create Blueprint on Render**:
   - Sign in to [https://dashboard.render.com](https://dashboard.render.com).
   - Click **New +** → **Blueprint** and connect your GitHub repository.
   - Render detects `render.yaml` (`runtime: docker`, `region: singapore`, `healthCheckPath: /api/health`).
3. **Enter Secret Key**:
   - Render prompts for `SARVAM_API_KEY` (`sync: false` in `render.yaml`). Paste your Sarvam subscription key there so it is stored encrypted in Render's environment settings and never in Git.
4. **Deploy & Verify**:
   - Click **Apply**. Once the build finishes and `/api/health` passes, Render assigns your real public HTTPS URL (`https://<service-name>.onrender.com`).
   - Open `https://<your-render-url>/api/health` to confirm `"sttConfigured": true, "llmConfigured": true`.

> **Important Note on Render Free Plan Cold Starts:**
> Render's `free` plan spins down idle web services after ~15 minutes of inactivity, causing the first request after sleep to take **30–60 seconds** to wake up. **Before a live judging session**, either open your public Render URL 2–3 minutes ahead of time to warm up the container, or upgrade `plan: starter` in Render Dashboard for always-on hosting.

---

## 12. How Judges Access the Public Application

- Judges simply open the deployed **HTTPS** URL (`https://<your-render-service>.onrender.com`) on any phone, tablet, or laptop browser — **no local installation, no VPN, no API key entry, and no localhost dependency**.
- Because the Express backend serves both the built React app and `/api/*` over HTTPS on the same origin, browser `MediaRecorder` microphone permissions work directly on judges' mobile and desktop browsers.

---

## 13. Privacy and Audio-Processing Explanation

- **Explicit User Action & Consent**: Microphone recording starts **only** when the user presses the microphone button and (when cloud STT is configured) explicitly accepts the Voice Privacy Notice. Users can click **Cancel** during recording (discarding audio without uploading) or **Stop using voice input** at any time.
- **In-Memory Only**: Audio is held briefly as an in-memory `Blob` in the browser and an in-memory `Buffer` in Express solely to forward to Sarvam Saaras v4 (`POST /api/transcribe`). No audio files are written to disk.
- **Zero Transcript / Audio Persistence**: Neither the browser nor the Express server stores audio clips or conversation transcripts in `localStorage`, databases, or server logs. Only optional family setup details (`parentName`, `contactName`, `whatsapp`) are saved locally in `localStorage` on the user's own device.
- **No Call Interception**: Thunai never listens in the background and never accesses phone calls or WhatsApp audio.

---

## 14. Known Limitations

- **Cloud STT & LLM Processing**: When `SARVAM_API_KEY` is configured and voice consent is granted, short audio clips (≤15s) and recent session text messages are processed by Sarvam AI's cloud APIs subject to Sarvam's availability, network latency, and terms.
- **Browser & Device Compatibility**: `MediaRecorder` MIME support varies across Chrome, Edge, Firefox, and iOS Safari (`audio/webm`, `audio/ogg`, `audio/mp4`); Thunai negotiates supported formats and falls back to browser `SpeechRecognition` or text input if unavailable.
- **Tamil/Tanglish Elderly Speech Accuracy**: Real-world recognition accuracy across diverse Tamil Nadu dialects, elderly speech cadences, soft voices, and noisy households requires validation with real elderly participants.
- **Tamil TTS Output**: Browser `speechSynthesis` requires an installed Tamil (`ta-IN`) system voice unless optional `.mp3` clips are placed in `web/public/audio/`. Large Tamil text and buttons always remain visible.
- **Single-Instance Rate Limiting**: Express rate limiters (`20 req/min` for `/api/chat`, `15 req/min` for `/api/transcribe` per IP) are stored in process memory; multi-replica deployments should use a shared store such as Redis.

---

## 15. Manual Judge-Testing Instructions

1. **Check Health & Mode**:
   - Open `/api/health` in the browser to view `{ status: "ok", sttConfigured, llmConfigured, provider: "sarvam" }`.
   - Open `/` and check the mode strip (`AI companion mode` with `SARVAM_API_KEY`, or `Scripted companion mode` without key).
2. **Test Everyday Tamil/Tanglish Conversation**:
   - Tap **பேச தொடங்கு** (accept the Voice Privacy Notice if using cloud voice, speak *"Innaiku romba tired-ah irukken"*, then tap **Stop & send** — or use **Type in Tamil / Tanglish instead**).
   - Confirm the transcript (`ஆம், சரி`) and verify Thunai responds warmly without false scam warnings.
3. **Test Harmless Mention vs Scam Impersonation**:
   - Send *"En paiyan police officer-ah vela seiraan"* or *"Naan inniku bank-ku poi passbook update pannen"* → verify **no** scam alert triggers (`guardRisk: "none"`).
   - Send *"Oru person phone panni police-nu solli OTP kettaaru"* → verify **HIGH WARNING** Safety Check card appears immediately with calm Tamil guidance.
4. **Test 1930 Escalation & Family Consent Gate**:
   - Answer follow-up questions with **ஆம்** / **இல்லை** until *"Panam anuppitteengala?"* appears.
   - Tap **ஆம்** → verify **Call 1930 first** (`tel:1930`) and urgent bank warning appear prominently.
   - Configure **⚙ Family setup** (`Amma`, `Karthik`, `+919876543210`). On family consent, verify tapping **இல்லை** opens **nothing**, whereas tapping **ஆம் – WhatsApp** opens a prefilled composer requiring manual Send.
5. **Inspect Diagnostics**:
   - Press `Ctrl+Shift+D` on desktop to inspect live `guardRisk`, `llmRisk`, `finalRisk`, `sttConfigured`, `voiceConsent`, and `phase`.

# Thunai (துணை) — Tamil AI Companion & Digital Safety Partner

Thunai is a voice-first, mobile-friendly Tamil & Tanglish AI companion built for older adults in Tamil Nadu. It combines warm everyday companionship with an independent deterministic **Safety Guard** that helps seniors recognise digital-arrest and phone-impersonation warning signs, reach trusted family members with explicit consent, and call India's **1930** cybercrime helpline immediately if money was transferred.

> **Core safety principle:** *Sarvam AI understands, converses, and speaks. The independent Safety Guard protects. Family and 1930 support.*

---

## 1. Product Overview

Older adults frequently experience everyday loneliness and are disproportionately targeted by "digital arrest" phone/video scams (callers impersonating police, CBI, customs, courts, or bank officials and demanding secrecy, OTPs, or "safe account" transfers).

Thunai provides:
- **Everyday Tamil/Tanglish companionship** powered by **Sarvam-105B Conversations** (`sarvam-105b-conversations`), plus a full **ScriptedCompanion** fallback when no API key is configured.
- **Code-mixed Tamil/Tanglish speech recognition** powered by **Sarvam Saaras v4** (`saaras:v4`, `ta-IN`, `codemix` mode), with automatic fallback to browser `SpeechRecognition` and large tap-to-type controls.
- **Spoken Tamil voice responses** powered by **Sarvam Bulbul v4 Flash** (`bulbul:v4-flash`, `ta-IN`, configurable `gokul_ta_narration` speaker, MP3 audio) with Replay, Stop, Voice ON/OFF toggle, autoplay-block recovery, and browser `speechSynthesis` fallback.
- **Independent Deterministic Safety Guard** that evaluates every transcript independently of the LLM and uses monotonic risk merging (`mergeRisk`) so an LLM can raise risk (`none` → `possible` → `high`) but **can never downgrade** a Safety Guard warning or declare a suspicious call "safe".
- **Judge Demo Mode ("Try Thunai · Simulated Practice Scenarios")** with three clearly labeled practice buttons (Scenario A: Everyday companion, Scenario B: Suspicious police/OTP call, Scenario C: Money already transferred) that feed directly into the live normalizer, Safety Guard, companion, and voice output pipeline.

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
    Bulbul["Sarvam Bulbul v4 Flash TTS<br/>POST https://api.sarvam.ai/text-to-speech"]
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

    Judge -->|"4. Reply Text -> POST /api/speak"| Express
    Express -->|"bulbul:v4-flash (gokul_ta_narration)"| Bulbul
    Bulbul -->|"Base64 MP3 Decoded in Memory"| Express
    Express -->|"audio/mpeg Stream"| Judge

    Guard -->|"Monotonic mergeRisk(guardRisk, llmRisk)"| Family
```

---

## 3. Technology and Model Stack

| Layer | Technology / Model | Configuration |
| :--- | :--- | :--- |
| **Frontend** | React 18, Vite 5, Accessible CSS | Mobile-first (`320px`–desktop), relative `/api/*` paths |
| **Backend** | Node.js (v20+ / v24), Express 4 | Single-origin SPA + API server, in-memory audio handling |
| **Speech-to-Text (STT)** | **Sarvam Saaras v4** | `model=saaras:v4`, `language_code=ta-IN`, `mode=codemix`, max `15s` |
| **Conversational LLM** | **Sarvam-105B Conversations** | `model=sarvam-105b-conversations`, `/v1/chat/completions`, JSON schema |
| **Text-to-Speech (TTS)** | **Sarvam Bulbul v4 Flash** | `model=bulbul:v4-flash`, `language_code=ta-IN`, `speaker=gokul_ta_narration`, `pace=0.95`, `output_audio_codec=mp3` |
| **Safety Engine** | Deterministic Safety Guard | 5 scam signal categories, clause-scoped negation, harmless context filter, monotonic `mergeRisk` |
| **Testing** | Vitest 2 | 11 test suites covering STT, LLM, TTS, Safety Guard, Consent, and Single-Origin Deployment |
| **Containers & Cloud** | Docker, Docker Compose, Render Blueprint | Root multi-stage `Dockerfile` + `render.yaml` (`region: singapore`) |

---

## 4. Environment Variables

Copy `.env.example` to `.env` at the repository root `D:\thunai\.env` for local secret configuration (never commit `.env`):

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

SARVAM_TTS_MODEL=bulbul:v4-flash
SARVAM_TTS_LANGUAGE=ta-IN
SARVAM_TTS_SPEAKER=gokul_ta_narration
SARVAM_TTS_PACE=0.95
SARVAM_TTS_CODEC=mp3
```

**Security rules:**
- The single `SARVAM_API_KEY` is read exclusively by the Node.js backend (`api/src/server.js`) and never exposed in any `VITE_*` variable, browser bundle, or `/api/health` response.
- `.env` and `.env.*` (except `.env.example`) are ignored by both `.gitignore` and `.dockerignore`.

---

## 5. Sarvam Saaras v4 Setup (Speech-to-Text)

- **Endpoint**: `POST /api/transcribe` → `POST https://api.sarvam.ai/speech-to-text`
- **Authentication**: `api-subscription-key: <SARVAM_API_KEY>` (server-side)
- **Parameters**: `model=saaras:v4`, `language_code=ta-IN`, `mode=codemix`
- **Privacy & Validation**:
  - Activated only after explicit user button press and acceptance of the Voice Privacy Notice.
  - Captures up to `15` seconds via browser `MediaRecorder`, stops all `MediaStreamTrack`s immediately when stopped or cancelled, and uploads in memory.
  - Backend validates MIME type (`audio/webm`, `audio/ogg`, `audio/wav`, `audio/mp4`, `audio/mpeg`, `audio/aac`, `audio/flac`), byte size, and duration (`≤15s`, including WAV header byte-rate check).
  - Automatic fallback to browser `SpeechRecognition` (`ta-IN`) and tap-to-type input if cloud STT is unconfigured or unavailable.

---

## 6. Sarvam-105B Conversations Setup (LLM Companion)

- **Endpoint**: `POST /api/chat` → `POST https://api.sarvam.ai/v1/chat/completions`
- **Authentication**: `api-subscription-key: <SARVAM_API_KEY>` (server-side)
- **Model**: `sarvam-105b-conversations` (`SARVAM_LLM_MODEL`)
- **Behaviour**:
  - Warm, brief Tamil/Tanglish responses for everyday conversation (tiredness, meals, sleep, wellbeing) as well as calm safety guidance.
  - Retains a bounded sliding window of the latest 10 messages in session memory.
  - Strict JSON schema validation and unsafe-reassurance filtering (rejects any model output claiming a suspicious caller is "safe" or "legitimate").
  - Automatic fallback to `ScriptedCompanion` when unconfigured or unreachable.

---

## 7. Sarvam Bulbul v4 Flash Setup (Text-to-Speech)

- **Endpoint**: `POST /api/speak` → `POST https://api.sarvam.ai/text-to-speech`
- **Authentication**: `api-subscription-key: <SARVAM_API_KEY>` (server-side)
- **Parameters**:
  - `model`: `bulbul:v4-flash`
  - `language_code`: `ta-IN`
  - `speaker`: `gokul_ta_narration` (configurable via `SARVAM_TTS_SPEAKER`; other official Tamil v4 voices include `vijay_ta_narration`, `aravind_ta_ads`, and `aravind_ta_suspense`)
  - `pace`: `0.95`
  - `output_audio_codec`: `mp3`
- **Playback Controls**:
  - Decodes `audios[0]` base64 MP3 in memory on the backend and streams `audio/mpeg` to the browser.
  - UI provides **🔊 Replay · மீண்டும் கேள்**, **⏹ Stop audio · நிறுத்து**, **🔔 Voice output: ON/OFF**, and a **▶️ Play Tamil audio** button if browser autoplay policies block initial playback.
  - Revokes blob object URLs after use and falls back to browser `speechSynthesis` (`ta-IN`) or visible Tamil text if TTS is unavailable.

---

## 8. Windows PowerShell Local Setup

### Single-Origin Production Mode on Windows (Recommended — Matches Public Deployment)

Run in **Windows PowerShell**:

```powershell
# 1. Install backend and frontend dependencies
cd D:\thunai\api
npm install

cd D:\thunai\web
npm install

# 2. Build the production React frontend into D:\thunai\web\dist
npm run build

# 3. Start the Express server (automatically loads D:\thunai\.env and serves UI + /api/* on port 3001)
cd D:\thunai\api
npm start
```

Open **http://localhost:3001**.

Verify health in PowerShell:
```powershell
Invoke-RestMethod http://localhost:3001/api/health | ConvertTo-Json -Depth 4
```

### Run Automated Tests (PowerShell)
```powershell
cd D:\thunai\web
npm run build
npm test
```

---

## 9. No-Key Demo Mode

When `SARVAM_API_KEY` is blank or unset:
- Thunai starts without errors in **Scripted companion mode**.
- `GET /api/health` returns HTTP `200` with `sttConfigured: false, llmConfigured: false, ttsConfigured: false`.
- `POST /api/chat`, `POST /api/transcribe`, and `POST /api/speak` return HTTP `503` (`key_not_set` / `stt_key_not_set` / `tts_key_not_set`), and the browser automatically uses `ScriptedCompanion`, browser speech/text input, and browser `speechSynthesis` / large Tamil text.

---

## 10. Docker Compose Startup

When Docker Desktop is installed and running:

```powershell
cd D:\thunai
docker compose config
docker compose up --build
```

Open **http://localhost:8080**. Stop with `docker compose down`.
- Starts cleanly without any `.env` file or API keys in Scripted mode.
- When `SARVAM_API_KEY` is present in `.env` or the shell environment, Saaras v4 STT, Sarvam-105B LLM, and Bulbul v4 Flash TTS are enabled automatically.

---

## 11. Public Render Deployment Instructions

Thunai includes a root multi-stage [Dockerfile](./Dockerfile) and Render Blueprint [render.yaml](./render.yaml) that serve the React UI and `/api/*` from a **single public HTTPS origin**.

1. **Connect GitHub Repository to Render**:
   - Push the repository to GitHub (`https://github.com/sakthimanoj0706/thunaiai.git`) after confirming `.env` is ignored (`git check-ignore -v .env`).
   - Sign in to [https://dashboard.render.com](https://dashboard.render.com) and click **New +** → **Blueprint**.
   - Select the `sakthimanoj0706/thunaiai` repository.
2. **Enter the Sarvam Secret Key**:
   - Render reads `render.yaml` (`runtime: docker`, `dockerfilePath: ./Dockerfile`, `region: singapore`, `healthCheckPath: /api/health`).
   - Because `SARVAM_API_KEY` is marked `sync: false`, Render prompts you in the dashboard to paste your `SARVAM_API_KEY` securely.
3. **Deploy the Blueprint**:
   - Click **Apply**. Render builds the multi-stage Docker image and verifies `GET /api/health` returns HTTP `200`.
4. **Obtain the Public HTTPS URL & Test from Another Device**:
   - Once live, copy the `https://<service-name>.onrender.com` URL shown at the top of your Render service page.
   - Open `https://<service-name>.onrender.com/api/health` on any laptop or mobile phone to confirm `"sttConfigured": true, "llmConfigured": true, "ttsConfigured": true`.

> **Render Free Plan Idle Sleep & Cold-Start Note:**
> On Render's Free plan, web services spin down after ~15 minutes of inactivity and take **30–60 seconds** to wake on the first request. **Before a live judging session**, open your public HTTPS URL 2–3 minutes ahead of time so the container is warm and responsive.

---

## 12. Privacy and Audio-Processing Explanation

- **Button-Gated Microphone & Explicit Cloud Consent**: Thunai never listens in the background, never intercepts phone or WhatsApp calls, and asks for explicit permission before sending voice audio to Sarvam Saaras v4. Users can cancel a recording (discarding audio before upload) or disable cloud voice input at any time.
- **In-Memory Audio Only**: Recorded speech blobs (`/api/transcribe`) and synthesized Bulbul MP3 audio (`/api/speak`) are processed purely in memory and never saved to disk.
- **Zero Transcript Persistence**: Conversation history exists only in current browser session memory. `localStorage` stores only optional family setup details (`parentName`, `contactName`, `whatsapp`).
- **Fresh Consent for External Actions**: WhatsApp (`wa.me`), SMS (`sms:`), trusted contact calls (`tel:`), and `tel:1930` links never execute automatically; WhatsApp/SMS links require fresh user confirmation and manual Send.

---

## 13. Known Limitations

- **Cloud Latency & Quota**: Live STT, LLM, and TTS calls depend on Sarvam AI network latency, rate limits, and credit balance.
- **Voice Persona Style**: `gokul_ta_narration` is a narration-style Tamil voice in the official `bulbul:v4-flash` catalog; speaker preference for elderly dialogue should be evaluated with real older adults and can be switched via `SARVAM_TTS_SPEAKER` (`vijay_ta_narration`, `aravind_ta_ads`, `aravind_ta_suspense`).
- **Real-Device Microphone & Dialect Coverage**: Recognition accuracy across diverse Tamil Nadu accents, soft elderly speech, and noisy rooms requires real-participant testing across devices.
- **Single-Process Rate Limiters**: In-memory rate limiters protect `/api/chat`, `/api/transcribe`, and `/api/speak` per container instance.

---

## 14. Judge Instructions & Live Demo Checklist

Judges can verify Thunai in under 3 minutes using this checklist:

1. **Open the Application & Check Health**:
   - Open the public HTTPS URL (or `http://localhost:3001` locally) and check `/api/health` (`sttConfigured`, `llmConfigured`, `ttsConfigured`).
2. **Test Normal Tamil/Tanglish Conversation (Scenario A)**:
   - Under **Try Thunai · Simulated Practice Scenarios**, tap **Scenario A · Everyday companion** (*"Innaiku romba tired-ah irukken."*).
   - Verify Thunai replies warmly in Tamil without triggering a scam warning.
3. **Test Tamil Voice Input (Saaras v4 STT)**:
   - Tap the large green **பேச தொடங்கு / பேசுங்கள்** button, accept the Voice Privacy Notice, speak a short Tamil or Tanglish sentence (e.g., *"Naan saaptuten"* or *"En paiyan police officer-ah vela seiraan"*), tap **Stop & send**, and confirm the transcript (`ஆம், சரி`).
   - Verify harmless police/bank mentions do **not** trigger false scam warnings.
4. **Hear Thunai's Tamil Voice Response (Bulbul v4 Flash TTS)**:
   - Listen to the spoken Tamil response (or tap **🔊 Replay · மீண்டும் கேள்** / **⏹ Stop audio** / **🔔 Voice output: ON/OFF**).
5. **Run Suspicious Police/OTP Practice Scenario (Scenario B)**:
   - Tap **Scenario B · Suspicious police call** (*"Oru person phone panni police-nu solli OTP kettaaru."*).
   - Verify the independent Safety Guard immediately raises **HIGH WARNING** and advises never sharing OTPs and ending the suspicious call.
6. **Run Money-Transferred Practice Scenario (Scenario C)**:
   - Tap **Scenario C · Money already transferred** (*"Avanga sonnadha nambi naan already panam transfer panniten."*).
   - Verify Thunai responds calmly and non-judgmentally without blaming the user.
7. **Verify 1930 Emergency Guidance**:
   - Confirm the urgent financial-loss banner and **Call 1930 first** (`tel:1930`) button appear prominently at the top of the Safety Check actions.
8. **Verify Explicit Family Consent Gate**:
   - On the family consent prompt (*"trusted contact-kku WhatsApp message anuppalaamaa?"*), tap **இல்லை** and verify no external WhatsApp or SMS link is opened (`"No family message was opened."`).

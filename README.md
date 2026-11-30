# Thunai (துணை) — Tamil Voice-First Digital Safety Companion

> **"A trusted voice, when fear takes over."**
> Hackathon track: **Everyday Access for All**

---

## ⚡ Quick Start — One Command (Docker)

> **Hackathon requirement:** *"Add a Docker setup file, so we can start your app with one command."*

With Docker Desktop running, from the repository root:

```powershell
git clone https://github.com/sakthimanoj0706/thunaiai.git
cd thunaiai
docker compose up --build
```

Then open **http://localhost:8080** in your browser.

- No API key is needed to start the app. Without a key, Thunai runs in **scripted companion mode** (see [No-Key Mode](#15-no-key-mode-no-sarvam-api-key)).
- Stop the app with `Ctrl + C` and then `docker compose down`.

New to Docker on Windows? Start at [Windows Prerequisites](#7-prerequisites--windows-11).

---

## Table of Contents

1. [What is Thunai?](#1-what-is-thunai)
2. [Problem and Solution](#2-problem-and-solution)
3. [Main Features](#3-main-features)
4. [Technology Stack](#4-technology-stack)
5. [Architecture](#5-architecture)
6. [Docker Setup Overview](#6-docker-setup-overview)
7. [Prerequisites — Windows 11](#7-prerequisites--windows-11)
8. [WSL 2 Setup](#8-wsl-2-setup)
9. [Docker Desktop Installation](#9-docker-desktop-installation)
10. [Verify Docker](#10-verify-docker)
11. [Get the Code](#11-get-the-code)
12. [One-Command Docker Startup](#12-one-command-docker-startup)
13. [Open the Application](#13-open-the-application)
14. [API Health Verification](#14-api-health-verification)
15. [No-Key Mode](#15-no-key-mode-no-sarvam-api-key)
16. [Sarvam API Configuration](#16-sarvam-api-configuration-live-ai-mode)
17. [Application Testing](#17-application-testing)
18. [Privacy and Security](#18-privacy-and-security)
19. [Troubleshooting (Windows)](#19-troubleshooting-windows)
20. [Test Status and Known Limitations](#20-test-status-and-known-limitations)

---

## 1. What is Thunai?

Thunai is a mobile-friendly, voice-first Tamil and Tanglish AI companion for older adults in Tamil Nadu. It supports everyday conversation. It also helps seniors recognise "digital arrest" and phone-impersonation warning signs, reach a trusted family member with their explicit consent, and call India's **1930** cybercrime helpline if money has already been transferred.

> **Core safety principle:** Sarvam AI understands, converses, and speaks. The independent Safety Guard protects. Family and 1930 support.

Thunai is **not** a call-interception or background-monitoring app. The user opens Thunai and presses the microphone button to describe a situation, ideally during a safe pause or after ending a suspicious call.

---

## 2. Problem and Solution

**Problem.** In digital-arrest scams, callers pretend to be police, CBI, customs, court, or bank officials. They threaten arrest, demand secrecy, and ask for OTPs or "safe account" transfers. Fear and isolation remove the second opinion an elderly person would normally get. Awareness campaigns and helplines matter, but many seniors still have no easy way to explain the situation in their own language at the moment they become suspicious.

**Solution.** Thunai gives seniors an accessible second opinion. They speak naturally in Tamil or Tanglish. Thunai transcribes the speech, checks it with an independent Safety Guard, replies with calm guidance in spoken Tamil, and points them to trusted human help: family, their bank, or 1930.

---

## 3. Main Features

| # | Feature | Implementation |
|---|---|---|
| 1 | Tamil/Tanglish voice-first companion | Large mic button, Tamil-script UI, short calm replies |
| 2 | Intentional microphone activation | Mic starts only after a button press and a Voice Privacy Notice consent; recording is capped at 15 s |
| 3 | Speech recognition | **Sarvam Saaras v4** (`saaras:v4`, `ta-IN`, `codemix`) via `POST /api/transcribe` |
| 4 | Conversational AI | **Sarvam-105B Conversations** (`sarvam-105b-conversations`) via `POST /api/chat`, with strict JSON schema validation |
| 5 | Tamil voice responses | **Sarvam Bulbul v4 Flash** (`bulbul:v4-flash`, speaker `gokul_ta_narration`) via `POST /api/speak`, with Replay, Stop, and Voice ON/OFF controls |
| 6 | Independent Safety Guard | Deterministic rules in the browser (normalizer, negation and harmless-context handling) evaluate every confirmed utterance |
| 7 | Monotonic risk merging | `none → possible → high`: the LLM can raise risk but can never downgrade a Safety Guard warning |
| 8 | Police/OTP scam warnings | HIGH WARNING card with the signals it noticed and safe next steps |
| 9 | 1930 emergency guidance | Shows a "Money may have been transferred" banner and a **Call 1930 first** (`tel:1930`) button |
| 10 | Trusted-contact consent flow | WhatsApp/SMS composer opens only after an explicit "ஆம்" and is never auto-sent |
| 11 | Text and browser fallback | Tap-to-type input, browser `SpeechRecognition`/`speechSynthesis`, and a `ScriptedCompanion` when no API key is set |
| 12 | Judge Demo Scenarios A, B, C | Clearly labelled **simulated practice inputs** (see below) |

**What is simulated vs. live in demo mode.** The three "Try Thunai · Simulated Practice Scenarios" buttons replace the *microphone input* with a fixed sample sentence:

- **Scenario A, Everyday companion:** *"Innaiku romba tired-ah irukken."*
- **Scenario B, Suspicious police call:** *"Oru person phone panni police-nu solli OTP kettaaru."*
- **Scenario C, Money already transferred:** *"Avanga sonnadha nambi naan already panam transfer panniten."*

Everything after the input is real. The sample text goes through the live normalizer, Safety Guard, companion (Sarvam-105B when configured, otherwise scripted), risk merge, and Tamil voice output. No real scam call, money transfer, or family alert takes place.

---

## 4. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18.3, Vite 5.4, mobile-first CSS, relative `/api/*` paths |
| Backend | Node.js 20 (Docker image `node:20-alpine`), Express 4.21 |
| Speech-to-Text | Sarvam Saaras v4 |
| LLM companion | Sarvam-105B Conversations |
| Text-to-Speech | Sarvam Bulbul v4 Flash |
| Safety | Independent deterministic Safety Guard and monotonic risk merge |
| Web server (Compose) | Nginx 1.27 (`nginx:1.27-alpine`) serving the React build and proxying `/api/*` |
| Containers | Docker and Docker Compose (`docker-compose.yml`), plus a root single-origin `Dockerfile` and `render.yaml` for cloud deployment |
| Tests | Vitest 2 (11 suites, 50 tests) |

---

## 5. Architecture

```mermaid
flowchart TD
    A["Elderly User"] --> B["React Thunai UI (Nginx container, port 8080)"]
    B --> C["SpeechInput (mic press + consent, max 15s)"]
    C -->|"POST /api/transcribe"| D["Node.js Express API (api container, port 3001 internal)"]
    D --> E["Sarvam Saaras v4 STT"]
    E -->|"Tamil/Tanglish transcript"| F["Normalizer"]
    F --> G["Independent Safety Guard"]
    F -->|"POST /api/chat"| H["Sarvam-105B Conversations"]
    G --> I["Monotonic Risk Merge"]
    H --> I
    I -->|"POST /api/speak"| J["Sarvam Bulbul v4 Flash TTS"]
    J --> K["Tamil Voice Response"]
    I --> L["1930 / Trusted Contact Guidance (explicit consent)"]
    D -.->|"No key: HTTP 503"| M["ScriptedCompanion + browser speech/text fallback"]
```

The normalizer, Safety Guard, and risk merge run in the browser. The Express backend only proxies the three Sarvam APIs and keeps `SARVAM_API_KEY` on the server.

---

## 6. Docker Setup Overview

These values come from the repository's `docker-compose.yml`, `api/Dockerfile`, `web/Dockerfile`, and `web/nginx.conf`:

| Service | Build context | Image base | Container port | Host port | Notes |
|---|---|---|---|---|---|
| `api` | `./api` | `node:20-alpine` | `3001` | *not published* (`expose` only) | Express API. Health check: `GET http://127.0.0.1:3001/api/health` every 10 s |
| `web` | `./web` | `node:20-alpine` build stage → `nginx:1.27-alpine` | `80` | **`8080`** (`"8080:80"`) | Serves the React build. Proxies `/api/*` to `http://api:3001/api/`. Starts only after `api` is healthy |

- **Browser URL:** http://localhost:8080
- **Frontend → backend:** the browser calls relative paths such as `/api/health` on port 8080. Nginx in the `web` container forwards them over Docker's internal network to the `api` service at `api:3001`. The browser never calls `localhost:3001`.
- **Environment:** the `api` service reads `SARVAM_*` variables from your shell or the root `.env` file (Docker Compose loads `.env` automatically). The `web` container receives no API key.
- **Image hygiene:** `.dockerignore` excludes `.env`, `.env.*`, `node_modules`, and build output, so secrets are never copied into images.

> The root `Dockerfile` and `render.yaml` serve a separate purpose: a single-container, single-origin deployment on Render, where Express serves both the UI and `/api/*` on `PORT`. `docker compose up --build` does not use them.

---

## 7. Prerequisites — Windows 11

You need:

- **Windows 11, 64-bit** (x86_64)
- **Hardware virtualization enabled** in BIOS/UEFI (Intel VT-x / AMD-V). To check it, open Task Manager → Performance → CPU and look at **Virtualization: Enabled**.
- **WSL 2**, version 2.1.5 or later
- **Docker Desktop for Windows** using the WSL 2 backend
- **Git for Windows**: https://git-scm.com/download/win
- **Internet connectivity**, needed to pull images and npm packages during the build, and for live Sarvam AI features
- At least **8 GB RAM** is recommended

Official Docker guide: https://docs.docker.com/desktop/setup/install/windows-install/

---

## 8. WSL 2 Setup

> If `wsl --version` already shows WSL 2.1.5 or newer and `wsl --status` shows `Default Version: 2`, skip to [Docker Desktop Installation](#9-docker-desktop-installation). Do not reinstall a working WSL.

1. Open **PowerShell as Administrator** and run:

   ```powershell
   wsl --install
   ```

2. **Restart Windows** if asked.

3. After the restart, open PowerShell again and run:

   ```powershell
   wsl --update
   wsl --version
   wsl --status
   wsl --list --verbose
   wsl --set-default-version 2
   ```

Docker Desktop does not need a separate Linux distribution such as Ubuntu. It creates its own `docker-desktop` WSL distribution.

---

## 9. Docker Desktop Installation

1. Open the official page: https://docs.docker.com/desktop/setup/install/windows-install/
2. Download **Docker Desktop for Windows — x86_64**. Do not use third-party mirrors or download scripts.
3. Run **`Docker Desktop Installer.exe`** and approve the Windows UAC prompt.
4. On the configuration screen, keep **"Use WSL 2 instead of Hyper-V (recommended)"** selected.
5. Finish the installation. Choose **Close and restart** or sign out if prompted.
6. Open **Docker Desktop** from the Start menu. Review and accept the Docker Subscription Service Agreement yourself.
7. In **Settings → General**, make sure **"Use the WSL 2 based engine"** is checked. Leave Docker in the default **Linux containers** mode.
8. Wait until Docker Desktop shows **Engine running**.

---

## 10. Verify Docker

Open a **new** PowerShell window:

```powershell
docker --version
docker compose version
docker version
docker info
```

- `docker --version` only shows that the **CLI** is installed.
- `docker version` must show both **Client** and **Server** sections, and `docker info` must print server details without errors. Those two outputs confirm that the **Docker Engine** is running. If they print `error during connect`, Docker Desktop is not running yet.

Run the official test container:

```powershell
docker run --rm hello-world
```

Expected output includes:

```text
Hello from Docker!
This message shows that your installation appears to be working correctly.
```

The `--rm` flag removes the test container after it exits.

---

## 11. Get the Code

### Fresh clone

```powershell
git clone https://github.com/sakthimanoj0706/thunaiai.git
cd thunaiai
docker compose config --quiet
```

Run all Docker commands from the **repository root**, the folder that contains `docker-compose.yml`. If `docker compose config --quiet` prints nothing and returns to the prompt, the Compose file is valid.

### Already have the project

If the repository is already on your machine, for example at `D:\thunai` (the folder name can differ from the repo name `thunaiai`):

```powershell
cd D:\thunai
git pull
docker compose config --quiet
```

---

## 12. One-Command Docker Startup

```powershell
docker compose up --build
```

This single command:

1. **Builds** two images:
   - `thunai-api`: installs the Express production dependencies and copies `api/src`.
   - `thunai-web`: runs `npm ci` and `vite build` for the React app, then copies the static build into an Nginx image with `web/nginx.conf`.
2. **Starts** the `api` container and waits until its health check (`/api/health`) passes.
3. **Starts** the `web` container and publishes it on **host port 8080**.

The first build downloads base images and npm packages. It can take a few minutes, depending on your connection.

You should see a log line similar to:

```text
api-1  | Thunai server listening on 0.0.0.0:3001; STT configured: false; LLM configured: false; TTS configured: false; static UI: false
```

With no API key, the three flags show `false`. With a valid key, they show `true`. `static UI: false` is expected in Compose, because Nginx, not Express, serves the UI.

### Detached mode (optional)

```powershell
docker compose up --build -d
```

### Monitor

```powershell
docker compose ps
docker compose logs -f
```

`docker compose ps` should list `thunai-api-1` as `Up (healthy)` and `thunai-web-1` as `Up` with `0.0.0.0:8080->80/tcp`.

### Stop safely

If the app is running in the foreground, press `Ctrl + C` first. Then run:

```powershell
docker compose down
```

> Do not use `docker compose down -v` or `docker system prune` for routine stops. Thunai needs neither, and they delete Docker data you may want to keep.

---

## 13. Open the Application

Open **http://localhost:8080**.

You should see the Thunai home screen (**Vanakkam Amma 🌼**) with:

- the large green microphone button (**பேச தொடங்கு**)
- the companion-mode indicator: *AI companion mode* or *Scripted companion mode*
- **⌨️ Type in Tamil / Tanglish instead**
- **Try Thunai · Simulated Practice Scenarios** (A, B, C)

Microphone access works on `http://localhost` because browsers treat localhost as a secure context. Chrome or Edge is recommended.

---

## 14. API Health Verification

```powershell
Invoke-RestMethod http://localhost:8080/api/health |
    ConvertTo-Json -Depth 5
```

Example response in no-key mode (it contains configuration flags only, never secrets):

```json
{
  "ok": true,
  "status": "ok",
  "provider": "sarvam",
  "configured": false,
  "sttConfigured": false,
  "llmConfigured": false,
  "ttsConfigured": false,
  "model": null,
  "stt": { "configured": false, "model": null, "language": "ta-IN", "mode": "codemix", "maxSeconds": 15 },
  "llm": { "configured": false, "model": null, "apiVersion": "v1" },
  "tts": { "configured": false, "model": null, "language": "ta-IN", "speaker": null, "pace": 0.95, "codec": "mp3" }
}
```

With a valid `SARVAM_API_KEY`, `sttConfigured`, `llmConfigured`, and `ttsConfigured` become `true`. The response also lists the model names `saaras:v4`, `sarvam-105b-conversations`, and `bulbul:v4-flash`.

### API endpoints

| Endpoint | Purpose | Without key |
|---|---|---|
| `GET /api/health` | Readiness and configuration booleans. Makes no paid calls and never returns keys. | `200` |
| `POST /api/transcribe` | `multipart/form-data` audio (field `file`, ≤ 15 s, validated MIME and size) → Saaras v4 transcript. Audio is handled in memory only. | `503 stt_key_not_set` |
| `POST /api/chat` | JSON `{ "messages": [...] }` (last 10 turns) → Sarvam-105B reply as validated JSON `{reply, risk, reasons, next_question}`. Unsafe "this call is safe" replies are rejected. | `503 key_not_set` |
| `POST /api/speak` | JSON `{ "text": "..." }` → Bulbul v4 Flash `audio/mpeg` bytes | `503 tts_key_not_set` |

When the backend returns `503`, the UI switches to the scripted companion and browser fallbacks automatically.

---

## 15. No-Key Mode (No Sarvam API Key)

Judges can start the full app **without any API key**:

```powershell
docker compose up --build
```

If no `.env` file exists, `docker-compose.yml` sets `SARVAM_API_KEY` to an empty value (`${SARVAM_API_KEY:-}`), and the app starts in scripted mode.

Expected behaviour (verified with an empty key, see [Test Status](#20-test-status-and-known-limitations)):

- The main screen loads and shows **Scripted companion mode**, with the notice *"AI companion key not set — running scripted mode."*
- `GET /api/health` returns `200` with `sttConfigured`, `llmConfigured`, and `ttsConfigured` all `false`.
- `POST /api/chat`, `/api/transcribe`, and `/api/speak` return `503`. The UI handles this without errors.
- The `ScriptedCompanion` replies in Tanglish. For example, Scenario A returns *"Aiyo, romba tired-ah irukkeengala? Konjam thanni kudichittu rest edunga."*
- The Safety Guard, HIGH WARNING, 1930 guidance, and family consent flow all keep working, because they run locally.
- Text input works. Browser `SpeechRecognition` and `speechSynthesis` are used where the browser supports them.

---

## 16. Sarvam API Configuration (Live AI Mode)

To enable live Saaras v4 STT, Sarvam-105B, and Bulbul v4 Flash, create a root `.env` file. Git ignores it (`.gitignore`), and Docker builds exclude it (`.dockerignore`).

Create it from the sample **only if `.env` does not already exist**:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set your key and keep the defaults from `.env.example`:

```env
SARVAM_API_KEY=<your-sarvam-subscription-key>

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

Other official Tamil v4 speakers you can use instead of `gokul_ta_narration`: `vijay_ta_narration`, `aravind_ta_ads`, `aravind_ta_suspense`.

> **Security rules**
> - **Never commit `.env`.** Before pushing, `git check-ignore -v .env` should print `.gitignore:1:.env`.
> - **Never put API keys in React/Vite variables** (`VITE_*`) or any frontend code.
> - **Never paste real credentials** into this README, issues, or screenshots.
> - Credentials belong **only on the backend**. Compose passes them to the `api` container only.
> - Live voice and AI features need **internet access** and a valid Sarvam account with available credits.

Apply the change by restarting:

```powershell
docker compose down
docker compose up --build
```

Then confirm:

```powershell
$h = Invoke-RestMethod http://localhost:8080/api/health
"sttConfigured=$($h.sttConfigured) llmConfigured=$($h.llmConfigured) ttsConfigured=$($h.ttsConfigured)"
```

All three values should be `True`.

---

## 17. Application Testing

### Judge walkthrough (about 3 minutes)

1. Open **http://localhost:8080** and check `/api/health` (see section 14).
2. **Scenario A · Everyday companion:** Thunai replies warmly in Tamil, with no scam warning.
3. **Real voice (live mode):** tap **பேச தொடங்கு**, accept the Voice Privacy Notice, and say a short Tamil/Tanglish sentence. Tap **Stop & send**, check the **Saaras v4 transcript**, and tap **ஆம், சரி**. Listen to the **Bulbul v4 Flash** Tamil reply. Use 🔊 Replay, ⏹ Stop audio, and 🔔 Voice output ON/OFF as needed.
4. **Scenario B · Suspicious police call:** the Safety Guard shows **HIGH WARNING** and advises never sharing OTPs and ending the call.
5. **Scenario C · Money already transferred:** Thunai responds calmly, with no blame, and shows **Call 1930 first** and the bank advice.
6. **Consent gate:** at *"trusted contact-kku WhatsApp message anuppalaamaa?"*, tap **இல்லை**. No message opens.

### Automated tests (optional, requires Node.js 20+ on the host)

```powershell
cd web
npm install
npm run build
npm test
```

---

## 18. Privacy and Security

- **Intentional microphone use:** recording starts only after the user presses the mic button. Thunai never listens in the background and never monitors or intercepts phone, WhatsApp, or video calls.
- **15-second limit:** each voice clip is capped at 15 s, checked in the browser and on the backend (including a WAV duration check).
- **Consent before cloud upload:** voice audio goes to Sarvam's cloud APIs only after the user accepts the Voice Privacy Notice. Users can cancel a recording or turn off cloud voice at any time.
- **No persistence by Thunai:** Thunai does not write audio or conversation transcripts to local disk, server disk, or `localStorage`. Conversation history exists only in browser memory for the current session. `localStorage` holds only optional family setup details (parent name, contact name, WhatsApp number). How Sarvam processes or retains submitted data is governed by Sarvam's own terms, not by Thunai.
- **Server-side credentials:** `SARVAM_API_KEY` is read only by the Express backend. It is never sent to the browser or returned by `/api/health`, and it is never written to logs. Logs record only the configured/not-configured booleans.
- **Independent Safety Guard:** it runs separately from the LLM. Merged risk is monotonic, so the LLM can raise risk but cannot downgrade it. LLM replies claiming a suspicious caller is "safe" or "genuine" are rejected.
- **Explicit consent for external actions:** WhatsApp (`wa.me`), SMS, trusted-contact calls, and `tel:1930` links never run automatically. WhatsApp and SMS open a composer only after the user confirms, and the user must press **Send** themselves.
- **Security headers:** CSP, `X-Frame-Options: DENY`, `nosniff`, a microphone-only Permissions-Policy, and per-IP rate limits on `/api/chat`, `/api/transcribe`, and `/api/speak`.

---

## 19. Troubleshooting (Windows)

**Docker Engine not running** (`error during connect`, `docker info` fails)
- Open Docker Desktop and wait for **Engine running**.
- Run `docker info` again.

**WSL problems**
```powershell
wsl --update
wsl --status
```
If virtualization is reported as disabled, enable Intel VT-x / AMD-V in your BIOS/UEFI settings. Use your laptop maker's instructions.

**Port 8080 already in use**
```powershell
Get-NetTCPConnection -LocalPort 8080 -State Listen | Select-Object LocalPort, OwningProcess
Get-Process -Id (Get-NetTCPConnection -LocalPort 8080 -State Listen).OwningProcess
```
Stop the conflicting program, then run `docker compose up --build` again. If you must use another port, change the host side of `"8080:80"` in `docker-compose.yml`, for example `"8081:80"`, and open that port instead. Keep the change local and document it.

**Container build fails**
```powershell
docker compose logs --tail=100
```
Check your internet connection. The build downloads `node:20-alpine`, `nginx:1.27-alpine`, and npm packages.

**Application not loading**
```powershell
docker compose ps
docker compose logs --tail=100
```
Make sure `thunai-api-1` shows `(healthy)`. The `web` container starts only after the `api` health check passes.

**Live AI shows "temporarily unavailable"**
- Check `/api/health`. If the flags are `false`, the key was not loaded: make sure `.env` is in the repository root and restart.
- If the flags are `true`, the Sarvam service, the network, or your credits may be temporarily unavailable. Thunai falls back to scripted mode safely.

**Stop and restart**
```powershell
docker compose down
docker compose up --build
```

Do not delete Docker data (`down -v`, `system prune`, or resetting Docker Desktop) as a first-line fix.

---

## 20. Test Status and Known Limitations

### Verification status (evidence-based)

| Area | Status | Evidence |
|---|---|---|
| Implemented | ✅ | React UI, Express API, Saaras v4 STT, Sarvam-105B LLM, Bulbul v4 Flash TTS, Safety Guard, monotonic risk merge, consent flow, 1930 guidance, scripted fallback, Demo Scenarios A/B/C |
| Automated tests | ✅ **50/50 passed** | `npm test` (Vitest 2.1.8): 11 suites covering riskMerge, answers, speechInput, companionFactory, consent, LLMCompanion, speechOutput, safetyGuard, App, deployment, apiServer. `npm run build` succeeds. |
| Real Sarvam APIs | ✅ Tested | Live `/api/chat` (Sarvam-105B), `/api/speak` (Bulbul v4 Flash, `audio/mpeg`), and `/api/transcribe` (Saaras v4) round-trip, called through the Docker-hosted backend |
| Physical microphone | ✅ User-confirmed | The project owner manually tested real speech through a physical microphone on their own device. No formal multi-device compatibility matrix yet. |
| Docker configured | ✅ | `docker-compose.yml` (api + web), `api/Dockerfile`, `web/Dockerfile`, `web/nginx.conf`, `.dockerignore`. `docker compose config --quiet` exits `0`. |
| Docker runtime verified | ✅ **Verified on Windows 11** | Docker Desktop 4.100.1 (Engine 29.9.3, Compose v5.7.1, WSL 2.6.3). `docker run --rm hello-world` passed. `docker compose up --build` built both images; `api` was `healthy` and `web` was published on `0.0.0.0:8080`. Verified in a browser (home screen, mobile layout, Scenarios A/B/C, HIGH WARNING, 1930 banner, consent modal). `/api/health` returned `200`. `docker compose down` stopped everything cleanly. |
| No-key Docker startup | ✅ Verified | Ran with an empty `SARVAM_API_KEY`: health `200` with all flags `false`; chat/transcribe/speak returned `503`; the UI showed *Scripted companion mode*, and Scenario A got a scripted Tanglish reply with no errors |
| Public deployment | ⏳ Not deployed | `render.yaml` and the root `Dockerfile` are ready, but there is no public URL yet |

### Known limitations

- **Cloud dependency:** live STT, LLM, and TTS need internet access, a valid Sarvam key, and available credits. Latency depends on the network and the Sarvam service. Offline use falls back to scripted and browser modes.
- **Dialect coverage:** recognition accuracy across Tamil Nadu accents, soft elderly speech, and noisy homes still needs testing with real participants.
- **Voice persona:** `gokul_ta_narration` is a narration-style voice. Which voice older adults prefer should be evaluated with them (it can be changed via `SARVAM_TTS_SPEAKER`).
- **Same-phone scams:** Thunai cannot interrupt an ongoing call. Users should open it during a safe pause, after hanging up, or from another phone.
- **AI can misunderstand:** STT and LLM output can be wrong. That is why the Safety Guard is independent, the merge is monotonic, transcripts are confirmed before processing, and Thunai never declares a caller "safe".
- **Rate limits are per container:** the in-memory rate limiters protect one instance only.
- **Not a guarantee:** Thunai is a supportive early-guidance tool. It does not replace family, banks, police, or the **1930** helpline.

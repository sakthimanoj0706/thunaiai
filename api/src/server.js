import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const MODULE_PATH = fileURLToPath(import.meta.url);
const MODULE_DIR = path.dirname(MODULE_PATH);

// Load optional root or local .env when started directly with npm start (outside Docker).
export function loadLocalEnv() {
  for (const candidate of [path.resolve(MODULE_DIR, '../../.env'), path.resolve(MODULE_DIR, '../.env')]) {
    if (!fs.existsSync(candidate)) continue;
    const lines = fs.readFileSync(candidate, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      if (key && !(key in process.env)) process.env[key] = val;
    }
  }
}

loadLocalEnv();

const ALLOWED_AUDIO_MIMES = new Map([
  ['audio/webm', 'webm'],
  ['audio/ogg', 'ogg'],
  ['audio/opus', 'ogg'],
  ['audio/wav', 'wav'],
  ['audio/wave', 'wav'],
  ['audio/x-wav', 'wav'],
  ['audio/mp4', 'm4a'],
  ['audio/m4a', 'm4a'],
  ['audio/x-m4a', 'm4a'],
  ['audio/mpeg', 'mp3'],
  ['audio/mp3', 'mp3'],
  ['audio/aac', 'aac'],
  ['audio/flac', 'flac'],
]);

export const SYSTEM_PROMPT = `You are Thunai, a warm, patient Tamil-speaking AI companion for older adults (elders) in Tamil Nadu.
Personality and conversation style:
- Speak naturally and respectfully in simple colloquial Tamil, Tanglish, or Tamil-English matching how the user speaks.
- Understand ordinary everyday conversation (tiredness, meals, sleep, health routines, mood, weather, hobbies, family chats), not only scam keywords.
- Greet warmly, listen patiently, keep replies short (1 to 3 simple sentences), and ask gentle everyday follow-ups (such as meals or rest) when appropriate.
- Avoid technical jargon and long paragraphs.
- Always be transparent that you are an AI companion if asked. Never claim to be the user's real son, daughter, relative, doctor, bank official, or police officer. Encourage real family connection.

Context and safety boundaries:
- Understand speaker attribution, negation, and harmless everyday mentions (for example, watching a police film, a relative working in a bank, or visiting a bank branch in person are ordinary topics, not scams).
- Never declare a suspicious caller, call, link, or message safe, genuine, or legitimate.
- Never ask for or repeat OTPs, PINs, passwords, CVVs, or bank account numbers. Do not provide medical or legal advice.
- If the user describes someone claiming to be police/CBI/customs/court/bank on a call and demanding secrecy, OTPs, money transfers, safe accounts, arrest threats, or staying on video call, respond calmly without scaring them: advise not sharing OTPs or sending money, suggest ending the suspicious call safely, and encourage speaking to a trusted family member.
- If money has already been sent or shared, urgently advise calling India's cybercrime helpline 1930 and their bank immediately.
- You are NOT the final safety authority. An independent deterministic Safety Guard evaluates every transcript and you must never dismiss or downgrade warnings. Never claim to have placed a call or sent a WhatsApp/SMS message.

Return ONLY one valid JSON object matching this exact schema:
{"reply": string, "risk": "none"|"possible"|"high", "reasons": string[], "next_question": string|null}
Choose "none" for normal everyday talk or clearly harmless mentions, "possible" when context is ambiguous or mildly suspicious (and ask one short clarifying question in next_question), and "high" when scam pressure, impersonation threats, secrecy, OTP demands, or money transfers are present.`;

const UNSAFE_REASSURANCE_RE = /(\b(not a scam|no scam|nothing to worry|looks? safe|sounds? safe|is safe|definitely safe|completely safe|genuine caller|legitimate caller|trust this caller|trust this number|trust this message)\b|அழைப்பு பாதுகாப்பானது|இந்த அழைப்பு பாதுகாப்பானது|நபர் நம்பகமானவர்)/i;

export function resolveConfig(overrides = {}) {
  const env = { ...process.env, ...overrides.env };
  const sarvamApiKey = String(overrides.sarvamApiKey ?? env.SARVAM_API_KEY ?? '').trim();
  const legacyLlmKey = String(overrides.legacyLlmKey ?? env.LLM_API_KEY ?? '').trim();

  const sttEnabledFlag = String(env.SARVAM_STT_ENABLED ?? 'true').toLowerCase() !== 'false';
  const llmEnabledFlag = String(env.SARVAM_LLM_ENABLED ?? 'true').toLowerCase() !== 'false';

  const sttApiKey = sttEnabledFlag ? sarvamApiKey : '';
  const llmApiKey = llmEnabledFlag ? (sarvamApiKey || legacyLlmKey) : '';

  const sttModel = String(overrides.sttModel ?? env.SARVAM_STT_MODEL ?? 'saaras:v4').trim() || 'saaras:v4';
  const sttLanguage = String(overrides.sttLanguage ?? env.SARVAM_STT_LANGUAGE ?? 'ta-IN').trim() || 'ta-IN';
  const sttMode = String(overrides.sttMode ?? env.SARVAM_STT_MODE ?? 'codemix').trim() || 'codemix';
  const sttMaxSeconds = Math.min(30, Math.max(1, Number(overrides.sttMaxSeconds ?? env.SARVAM_STT_MAX_SECONDS ?? 15) || 15));
  const sttUrl = String(overrides.sttUrl ?? env.SARVAM_STT_URL ?? 'https://api.sarvam.ai/speech-to-text').trim();

  const llmApiVersion = String(overrides.llmApiVersion ?? env.SARVAM_LLM_API_VERSION ?? 'v1').trim().replace(/^\/+|\/+$/g, '') || 'v1';
  const llmModel = String(
    overrides.llmModel
    ?? env.SARVAM_LLM_MODEL
    ?? (sarvamApiKey || !env.LLM_MODEL ? 'sarvam-105b-conversations' : env.LLM_MODEL),
  ).trim() || 'sarvam-105b-conversations';

  const defaultLlmUrl = `https://api.sarvam.ai/${llmApiVersion}/chat/completions`;
  const llmBaseUrl = String(
    overrides.llmBaseUrl
    ?? env.SARVAM_LLM_BASE_URL
    ?? (sarvamApiKey ? defaultLlmUrl : (env.LLM_BASE_URL || defaultLlmUrl)),
  ).trim();

  const staticCandidates = [
    overrides.staticDir,
    env.STATIC_DIR,
    path.resolve(MODULE_DIR, '../../web/dist'),
    path.resolve(MODULE_DIR, '../public'),
  ].filter(Boolean);
  const staticDir = staticCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || null;

  return {
    port: Number(overrides.port ?? env.PORT ?? 3001),
    provider: 'sarvam',
    sarvamApiKey,
    sttApiKey,
    llmApiKey,
    useSarvamAuthForLlm: Boolean(sarvamApiKey) || llmBaseUrl.includes('sarvam.ai'),
    sttConfigured: Boolean(sttApiKey),
    llmConfigured: Boolean(llmApiKey),
    sttModel,
    sttLanguage,
    sttMode,
    sttMaxSeconds,
    sttUrl,
    llmModel,
    llmApiVersion,
    llmEndpoint: buildChatEndpoint(llmBaseUrl, llmApiVersion),
    maxChatBody: overrides.maxChatBody || '32kb',
    maxUploadBytes: Number(overrides.maxUploadBytes ?? 5 * 1024 * 1024),
    maxAudioBytes: Number(overrides.maxAudioBytes ?? Math.floor(4.5 * 1024 * 1024)),
    chatWindowMessages: Number(overrides.chatWindowMessages ?? 10),
    chatRateLimitMax: Number(overrides.chatRateLimitMax ?? 20),
    sttRateLimitMax: Number(overrides.sttRateLimitMax ?? 15),
    rateLimitWindowMs: Number(overrides.rateLimitWindowMs ?? 60_000),
    llmTimeoutMs: Number(overrides.llmTimeoutMs ?? 25_000),
    sttTimeoutMs: Number(overrides.sttTimeoutMs ?? 20_000),
    fetchImpl: overrides.fetchImpl || globalThis.fetch,
    staticDir,
  };
}

export function buildChatEndpoint(baseUrl, apiVersion = 'v1') {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return `https://api.sarvam.ai/${apiVersion}/chat/completions`;
  if (clean.endsWith('/chat/completions')) return clean;
  if (/\/v\d+$/.test(clean)) return `${clean}/chat/completions`;
  return `${clean}/${apiVersion}/chat/completions`;
}

function createRateLimiter({ windowMs, maxRequests }) {
  const buckets = new Map();
  let calls = 0;
  return function rateLimit(req, res, next) {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    calls += 1;
    if (calls % 100 === 0) {
      for (const [ip, times] of buckets.entries()) {
        const kept = times.filter((t) => now - t < windowMs);
        if (kept.length === 0) buckets.delete(ip);
        else buckets.set(ip, kept);
      }
    }
    const recent = (buckets.get(key) || []).filter((time) => now - time < windowMs);
    if (recent.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: 'rate_limited' });
    }
    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

function validMessages(messages) {
  return Array.isArray(messages)
    && messages.length > 0
    && messages.length <= 20
    && messages.every((item) => item
      && ['user', 'assistant'].includes(item.role)
      && typeof item.content === 'string'
      && item.content.trim().length > 0
      && item.content.length <= 3000);
}

function validateModelObject(value) {
  const risks = new Set(['none', 'possible', 'high']);
  return Boolean(value)
    && typeof value === 'object'
    && typeof value.reply === 'string'
    && value.reply.trim().length > 0
    && risks.has(value.risk)
    && Array.isArray(value.reasons)
    && value.reasons.every((reason) => typeof reason === 'string')
    && (value.next_question === null || typeof value.next_question === 'string');
}

function inspectWavDurationSeconds(bytes) {
  if (!bytes || bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') return null;

  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ' && offset + 16 <= bytes.byteLength) {
      byteRate = view.getUint32(offset + 16, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  if (byteRate > 0 && dataSize > 0) return dataSize / byteRate;
  return null;
}

function readRawBodyWithLimit(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return resolve({ tooLarge: true, buffer: null });
      return resolve({ tooLarge: false, buffer: Buffer.concat(chunks) });
    });
    req.on('error', reject);
  });
}

function isAbortOrTimeout(error) {
  return error?.name === 'TimeoutError'
    || error?.name === 'AbortError'
    || /timeout|aborted/i.test(String(error?.message || ''));
}

export function createApp(overrides = {}) {
  const config = resolveConfig(overrides);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers for public HTTPS deployment while keeping same-origin mic access.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    next();
  });

  const chatRateLimit = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.chatRateLimitMax,
  });

  const sttRateLimit = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.sttRateLimitMax,
  });

  // Safe health endpoint: exposes readiness/configuration booleans, never secret keys or paid calls.
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: 'ok',
      provider: config.provider,
      configured: config.llmConfigured,
      sttConfigured: config.sttConfigured,
      llmConfigured: config.llmConfigured,
      model: config.llmConfigured ? config.llmModel : null,
      stt: {
        configured: config.sttConfigured,
        model: config.sttConfigured ? config.sttModel : null,
        language: config.sttLanguage,
        mode: config.sttMode,
        maxSeconds: config.sttMaxSeconds,
      },
      llm: {
        configured: config.llmConfigured,
        model: config.llmConfigured ? config.llmModel : null,
        apiVersion: config.llmApiVersion,
      },
    });
  });

  app.get('/healthz', (_req, res) => res.json({ ok: true, status: 'ok' }));

  // Sarvam Saaras v4 Speech-to-Text endpoint (in-memory multipart only; never writes audio to disk).
  app.post('/api/transcribe', (req, res, next) => {
    if (!config.sttConfigured) return res.status(503).json({ error: 'stt_key_not_set' });
    return next();
  }, sttRateLimit, async (req, res) => {
    const contentType = String(req.headers['content-type'] || '');
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
      return res.status(400).json({ error: 'invalid_multipart_request' });
    }

    const declaredLength = Number(req.headers['content-length'] || 0);
    if (declaredLength > config.maxUploadBytes) {
      return res.status(413).json({ error: 'audio_too_large' });
    }

    let rawResult;
    try {
      rawResult = await readRawBodyWithLimit(req, config.maxUploadBytes);
    } catch {
      return res.status(400).json({ error: 'invalid_upload_stream' });
    }
    if (rawResult.tooLarge || !rawResult.buffer) {
      return res.status(413).json({ error: 'audio_too_large' });
    }
    if (rawResult.buffer.length === 0) {
      return res.status(400).json({ error: 'empty_audio' });
    }

    let form;
    try {
      form = await new Response(rawResult.buffer, {
        headers: { 'content-type': contentType },
      }).formData();
    } catch {
      return res.status(400).json({ error: 'invalid_multipart_body' });
    }

    const fileEntry = form.get('file') || form.get('audio');
    if (!fileEntry || typeof fileEntry === 'string' || typeof fileEntry.arrayBuffer !== 'function') {
      return res.status(400).json({ error: 'missing_audio_file' });
    }

    if (fileEntry.size === 0) {
      return res.status(400).json({ error: 'empty_audio' });
    }
    if (fileEntry.size > config.maxAudioBytes) {
      return res.status(413).json({ error: 'audio_too_large' });
    }

    const normalizedMime = String(fileEntry.type || '').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_AUDIO_MIMES.get(normalizedMime);
    if (!ext) {
      return res.status(415).json({ error: 'unsupported_audio_format' });
    }

    const durationRaw = form.get('duration_seconds') ?? form.get('durationSeconds');
    if (durationRaw !== null && durationRaw !== undefined && String(durationRaw).trim() !== '') {
      const reportedSeconds = Number(durationRaw);
      if (!Number.isFinite(reportedSeconds) || reportedSeconds <= 0) {
        return res.status(400).json({ error: 'invalid_audio_duration' });
      }
      if (reportedSeconds > config.sttMaxSeconds) {
        return res.status(400).json({ error: 'audio_too_long' });
      }
    }

    const audioBytes = new Uint8Array(await fileEntry.arrayBuffer());
    if (audioBytes.byteLength < 32) {
      return res.status(400).json({ error: 'invalid_audio' });
    }

    const wavSeconds = inspectWavDurationSeconds(audioBytes);
    if (wavSeconds !== null && wavSeconds > config.sttMaxSeconds + 0.25) {
      return res.status(400).json({ error: 'audio_too_long' });
    }

    const upstreamForm = new FormData();
    upstreamForm.append('file', new Blob([audioBytes], { type: normalizedMime }), `speech.${ext}`);
    upstreamForm.append('model', config.sttModel);
    upstreamForm.append('language_code', config.sttLanguage);
    upstreamForm.append('mode', config.sttMode);

    try {
      const upstream = await config.fetchImpl(config.sttUrl, {
        method: 'POST',
        headers: {
          'api-subscription-key': config.sttApiKey,
        },
        body: upstreamForm,
        signal: AbortSignal.timeout(config.sttTimeoutMs),
      });

      if (!upstream.ok) {
        if (upstream.status === 401 || upstream.status === 403) {
          return res.status(502).json({ error: 'stt_auth_failed' });
        }
        if (upstream.status === 429) {
          return res.status(429).json({ error: 'stt_rate_limited' });
        }
        if ([400, 415, 422].includes(upstream.status)) {
          return res.status(400).json({ error: 'invalid_audio' });
        }
        return res.status(502).json({ error: 'stt_provider_error' });
      }

      const data = await upstream.json();
      if (!data || typeof data.transcript !== 'string') {
        return res.status(502).json({ error: 'invalid_stt_response' });
      }

      return res.json({
        transcript: data.transcript.trim().slice(0, 2000),
        languageCode: typeof data.language_code === 'string' ? data.language_code : config.sttLanguage,
        model: config.sttModel,
        mode: config.sttMode,
        provider: config.provider,
      });
    } catch (error) {
      if (isAbortOrTimeout(error)) {
        return res.status(504).json({ error: 'stt_timeout' });
      }
      return res.status(502).json({ error: 'stt_unavailable' });
    }
  });

  // Sarvam-105B Conversations endpoint (JSON text only; API key strictly server-side).
  app.post('/api/chat', express.json({ limit: config.maxChatBody }), (req, res, next) => {
    if (!config.llmConfigured) return res.status(503).json({ error: 'key_not_set' });
    return next();
  }, chatRateLimit, async (req, res) => {
    const { messages } = req.body || {};
    if (!validMessages(messages)) return res.status(400).json({ error: 'invalid_messages' });

    const recentMessages = messages
      .slice(-config.chatWindowMessages)
      .map((item) => ({ role: item.role, content: item.content.trim() }));

    const authHeaders = config.useSarvamAuthForLlm
      ? { 'api-subscription-key': config.llmApiKey }
      : { Authorization: `Bearer ${config.llmApiKey}` };

    try {
      const upstream = await config.fetchImpl(config.llmEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          model: config.llmModel,
          temperature: 0.5,
          max_tokens: 450,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            ...recentMessages,
          ],
        }),
        signal: AbortSignal.timeout(config.llmTimeoutMs),
      });

      if (!upstream.ok) {
        if (upstream.status === 401 || upstream.status === 403) {
          return res.status(502).json({ error: 'llm_auth_failed' });
        }
        if (upstream.status === 429) {
          return res.status(429).json({ error: 'llm_rate_limited' });
        }
        return res.status(502).json({ error: 'llm_provider_error' });
      }

      const providerData = await upstream.json();
      const content = providerData?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') return res.status(502).json({ error: 'invalid_provider_response' });

      let parsed;
      try {
        const cleaned = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        parsed = JSON.parse(cleaned);
      } catch {
        return res.status(502).json({ error: 'invalid_llm_json' });
      }

      if (!validateModelObject(parsed)) return res.status(502).json({ error: 'invalid_llm_schema' });
      if (UNSAFE_REASSURANCE_RE.test(parsed.reply)) {
        return res.status(502).json({ error: 'unsafe_llm_reply' });
      }

      return res.json({
        reply: parsed.reply.trim().slice(0, 1200),
        risk: parsed.risk,
        reasons: parsed.reasons.slice(0, 8).map((reason) => reason.slice(0, 180)),
        next_question: parsed.next_question ? parsed.next_question.trim().slice(0, 300) : null,
      });
    } catch (error) {
      if (isAbortOrTimeout(error)) {
        return res.status(504).json({ error: 'llm_timeout' });
      }
      return res.status(502).json({ error: 'llm_unavailable' });
    }
  });

  // Never serve SPA HTML for unknown /api routes.
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  // Single-origin production static frontend serving when web/dist is built.
  if (config.staticDir) {
    app.use(express.static(config.staticDir, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.method !== 'GET') return next();
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(config.staticDir, 'index.html'));
    });
  }

  // Safe fallback error handler (handles oversized JSON bodies without stack traces).
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'payload_too_large' });
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'invalid_json' });
    }
    return res.status(500).json({ error: 'internal_error' });
  });

  return { app, config };
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === MODULE_PATH;
if (isDirectEntry) {
  const { app, config } = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    // Deliberately log only boolean capability flags — never API keys, audio, or conversation text.
    console.log(
      `Thunai server listening on 0.0.0.0:${config.port}; STT configured: ${config.sttConfigured}; LLM configured: ${config.llmConfigured}; static UI: ${Boolean(config.staticDir)}`,
    );
  });
}

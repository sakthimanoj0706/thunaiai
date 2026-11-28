import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../api/src/server.js';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..');

function buildWavBuffer({ durationSeconds = 1, sampleRate = 8000 } = {}) {
  const numSamples = Math.floor(durationSeconds * sampleRate);
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // byteRate
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

async function startTestServer(overrides = {}) {
  const { app } = createApp({
    env: {
      SARVAM_API_KEY: '',
      LLM_API_KEY: '',
      ...overrides.env,
    },
    ...overrides,
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

describe('Thunai Express backend: Sarvam Saaras v4 STT, Sarvam-105B LLM, security & single-origin', () => {
  const activeServers = [];

  afterEach(async () => {
    while (activeServers.length) {
      const srv = activeServers.pop();
      await srv.close();
    }
    vi.restoreAllMocks();
  });

  it('starts without API keys, reports sttConfigured/llmConfigured false on /api/health, and never exposes keys', async () => {
    const fetchSpy = vi.fn();
    const srv = await startTestServer({ fetchImpl: fetchSpy });
    activeServers.push(srv);

    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(healthRes.headers.get('x-frame-options')).toBe('DENY');
    expect(healthRes.headers.get('permissions-policy')).toContain('microphone=(self)');
    expect(healthRes.headers.get('access-control-allow-origin')).toBeNull();

    const health = await healthRes.json();
    expect(health.status).toBe('ok');
    expect(health.provider).toBe('sarvam');
    expect(health.sttConfigured).toBe(false);
    expect(health.llmConfigured).toBe(false);
    expect(health.ttsConfigured).toBe(false);
    expect(JSON.stringify(health)).not.toContain('SARVAM_API_KEY');
    expect(fetchSpy).not.toHaveBeenCalled();

    const sttRes = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST' });
    expect(sttRes.status).toBe(503);
    expect(await sttRes.json()).toEqual({ error: 'stt_key_not_set' });

    const ttsRes = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'வணக்கம்' }),
    });
    expect(ttsRes.status).toBe(503);
    expect(await ttsRes.json()).toEqual({ error: 'tts_key_not_set' });

    const chatRes = await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Vanakkam' }] }),
    });
    expect(chatRes.status).toBe(503);
    expect(await chatRes.json()).toEqual({ error: 'key_not_set' });
  });

  it('forwards multipart audio to Sarvam Saaras v4 with model=saaras:v4, language_code=ta-IN, mode=codemix and api-subscription-key', async () => {
    let capturedUrl = '';
    let capturedHeaders = {};
    let capturedForm = null;

    const mockFetch = vi.fn().mockImplementation(async (url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      capturedForm = init.body;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          request_id: 'req_123',
          transcript: 'Oru person phone panni police-nu solli OTP kettaaru.',
          language_code: 'ta-IN',
        }),
      };
    });

    const srv = await startTestServer({
      sarvamApiKey: 'sk_test_secret_sarvam',
      fetchImpl: mockFetch,
    });
    activeServers.push(srv);

    const wav = buildWavBuffer({ durationSeconds: 2 });
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'clip.wav');
    form.append('duration_seconds', '2');

    const res = await fetch(`${srv.baseUrl}/api/transcribe`, {
      method: 'POST',
      body: form,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(capturedUrl).toBe('https://api.sarvam.ai/speech-to-text');
    expect(capturedHeaders['api-subscription-key']).toBe('sk_test_secret_sarvam');
    expect(capturedForm.get('model')).toBe('saaras:v4');
    expect(capturedForm.get('language_code')).toBe('ta-IN');
    expect(capturedForm.get('mode')).toBe('codemix');
    expect(capturedForm.get('file')).toBeTruthy();

    expect(body).toEqual({
      transcript: 'Oru person phone panni police-nu solli OTP kettaaru.',
      languageCode: 'ta-IN',
      model: 'saaras:v4',
      mode: 'codemix',
      provider: 'sarvam',
    });
    expect(JSON.stringify(body)).not.toContain('sk_test_secret_sarvam');
  });

  it('rejects empty audio, unsupported audio format, oversized uploads, and recordings > 15s', async () => {
    const mockFetch = vi.fn();
    const srv = await startTestServer({
      sarvamApiKey: 'sk_test_secret_sarvam',
      maxUploadBytes: 40_000,
      maxAudioBytes: 30_000,
      fetchImpl: mockFetch,
    });
    activeServers.push(srv);

    // 1. Unsupported format
    const badMimeForm = new FormData();
    badMimeForm.append('file', new Blob([Buffer.alloc(128, 1)], { type: 'text/plain' }), 'notes.txt');
    const unsupported = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: badMimeForm });
    expect(unsupported.status).toBe(415);
    expect(await unsupported.json()).toEqual({ error: 'unsupported_audio_format' });

    // 2. Empty file
    const emptyForm = new FormData();
    emptyForm.append('file', new Blob([], { type: 'audio/webm' }), 'empty.webm');
    const emptyRes = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: emptyForm });
    expect(emptyRes.status).toBe(400);
    expect(await emptyRes.json()).toEqual({ error: 'empty_audio' });

    // 3. Duration > 15s (reported metadata)
    const longMetaForm = new FormData();
    longMetaForm.append('file', new Blob([Buffer.alloc(200, 2)], { type: 'audio/webm' }), 'long.webm');
    longMetaForm.append('duration_seconds', '19.5');
    const tooLongMeta = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: longMetaForm });
    expect(tooLongMeta.status).toBe(400);
    expect(await tooLongMeta.json()).toEqual({ error: 'audio_too_long' });

    // 4. Duration > 15s (actual WAV byteRate header even without form field)
    const longWav = buildWavBuffer({ durationSeconds: 16, sampleRate: 500 });
    const longWavForm = new FormData();
    longWavForm.append('file', new Blob([longWav], { type: 'audio/wav' }), 'long.wav');
    const tooLongWav = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: longWavForm });
    expect(tooLongWav.status).toBe(400);
    expect(await tooLongWav.json()).toEqual({ error: 'audio_too_long' });

    // 5. Oversized upload
    const hugeForm = new FormData();
    hugeForm.append('file', new Blob([Buffer.alloc(50_000, 3)], { type: 'audio/webm' }), 'huge.webm');
    const tooLarge = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: hugeForm });
    expect(tooLarge.status).toBe(413);
    expect(await tooLarge.json()).toEqual({ error: 'audio_too_large' });

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('handles STT auth failure, rate limit, timeout, and provider error without leaking raw errors or keys', async () => {
    let mode = 'auth';
    const mockFetch = vi.fn().mockImplementation(async () => {
      if (mode === 'auth') return { ok: false, status: 401, text: async () => 'Invalid key sk_secret' };
      if (mode === 'rate') return { ok: false, status: 429 };
      if (mode === 'error') return { ok: false, status: 500 };
      if (mode === 'badjson') return { ok: true, status: 200, json: async () => ({ unexpected: true }) };
      const timeoutErr = new Error('The operation was aborted due to timeout');
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    });

    const srv = await startTestServer({
      sarvamApiKey: 'sk_secret',
      fetchImpl: mockFetch,
    });
    activeServers.push(srv);

    const makeForm = () => {
      const f = new FormData();
      f.append('file', new Blob([Buffer.alloc(200, 7)], { type: 'audio/webm' }), 'clip.webm');
      f.append('duration_seconds', '2');
      return f;
    };

    const r1 = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: makeForm() });
    expect(r1.status).toBe(502);
    expect(await r1.json()).toEqual({ error: 'stt_auth_failed' });

    mode = 'rate';
    const r2 = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: makeForm() });
    expect(r2.status).toBe(429);
    expect(await r2.json()).toEqual({ error: 'stt_rate_limited' });

    mode = 'error';
    const r3 = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: makeForm() });
    expect(r3.status).toBe(502);
    expect(await r3.json()).toEqual({ error: 'stt_provider_error' });

    mode = 'badjson';
    const r4 = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: makeForm() });
    expect(r4.status).toBe(502);
    expect(await r4.json()).toEqual({ error: 'invalid_stt_response' });

    mode = 'timeout';
    const r5 = await fetch(`${srv.baseUrl}/api/transcribe`, { method: 'POST', body: makeForm() });
    expect(r5.status).toBe(504);
    expect(await r5.json()).toEqual({ error: 'stt_timeout' });
  });

  it('calls Sarvam-105B Conversations at https://api.sarvam.ai/v1/chat/completions with session windowing and handles errors/rate limits without fabricated replies', async () => {
    let seenUrl = '';
    let seenHeaders = {};
    let seenBody = null;
    let llmScenario = 'tamil_daily';

    const mockFetch = vi.fn().mockImplementation(async (url, init) => {
      seenUrl = url;
      seenHeaders = init.headers;
      seenBody = JSON.parse(init.body);
      if (llmScenario === '403') return { ok: false, status: 403 };
      if (llmScenario === '500') return { ok: false, status: 500 };
      if (llmScenario === 'network') throw new Error('ECONNREFUSED');

      const replyPayload = llmScenario === 'tamil_daily'
        ? {
            reply: 'Aiyo, romba tired-ah? Konjam rest edunga. Innaiku saaptingala?',
            risk: 'none',
            reasons: [],
            next_question: 'Innaiku saaptingala?',
          }
        : {
            reply: 'Seri, bayapadadheenga. OTP-ai yaarukkum share panna koodadhu.',
            risk: 'high',
            reasons: ['police impersonation', 'OTP request'],
            next_question: 'Ippo andha call-la irukkeengala?',
          };

      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify(replyPayload) } }],
        }),
      };
    });

    const srv = await startTestServer({
      sarvamApiKey: 'sk_sarvam_chat_key',
      chatWindowMessages: 4,
      chatRateLimitMax: 6,
      fetchImpl: mockFetch,
    });
    activeServers.push(srv);

    const history = [
      { role: 'user', content: 'Vanakkam Thunai' },
      { role: 'assistant', content: 'Vanakkam Amma, eppadi irukkeenga?' },
      { role: 'user', content: 'Kaalaila idli saapten' },
      { role: 'assistant', content: 'Romba nalladhu!' },
      { role: 'user', content: 'Innaiku romba tired-ah irukken.' },
    ];

    const okRes = await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history }),
    });
    expect(okRes.status).toBe(200);
    const okData = await okRes.json();
    expect(seenUrl).toBe('https://api.sarvam.ai/v1/chat/completions');
    expect(seenHeaders['api-subscription-key']).toBe('sk_sarvam_chat_key');
    expect(seenBody.model).toBe('sarvam-105b-conversations');
    expect(seenBody.messages[0].role).toBe('system');
    // 1 system prompt + 4 windowed recent messages = 5
    expect(seenBody.messages).toHaveLength(5);
    expect(okData.reply).toContain('Innaiku saaptingala?');

    llmScenario = '403';
    const authFail = await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'வணக்கம்' }] }),
    });
    expect(authFail.status).toBe(502);
    expect(await authFail.json()).toEqual({ error: 'llm_auth_failed' });

    llmScenario = '500';
    const srvFail = await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'வணக்கம்' }] }),
    });
    expect(srvFail.status).toBe(502);
    expect(await srvFail.json()).toEqual({ error: 'llm_provider_error' });

    llmScenario = 'network';
    const netFail = await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'வணக்கம்' }] }),
    });
    expect(netFail.status).toBe(502);
    expect(await netFail.json()).toEqual({ error: 'llm_unavailable' });

    // Exhaust chat rate limit (max 6)
    llmScenario = 'tamil_daily';
    await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'ping 5' }] }),
    });
    await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'ping 6' }] }),
    });
    const limited = await fetch(`${srv.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'ping 7' }] }),
    });
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: 'rate_limited' });
  });

  it('keeps STT, LLM, and TTS configuration logically separable while sharing SARVAM_API_KEY', async () => {
    const srv = await startTestServer({
      sarvamApiKey: 'sk_shared_sarvam',
      env: { SARVAM_STT_ENABLED: 'false', SARVAM_LLM_ENABLED: 'true', SARVAM_TTS_ENABLED: 'true' },
    });
    activeServers.push(srv);

    const health = await (await fetch(`${srv.baseUrl}/api/health`)).json();
    expect(health.sttConfigured).toBe(false);
    expect(health.llmConfigured).toBe(true);
    expect(health.ttsConfigured).toBe(true);
    expect(health.tts.model).toBe('bulbul:v4-flash');
    expect(health.tts.speaker).toBe('gokul_ta_narration');
  });

  it('calls Sarvam Bulbul v4 Flash at https://api.sarvam.ai/text-to-speech, decodes base64 MP3, and handles validation/errors', async () => {
    let seenUrl = '';
    let seenHeaders = {};
    let seenPayload = null;
    let ttsScenario = 'ok';
    const fakeMp3 = Buffer.from('ID3-mock-tamil-mp3-audio-bytes');

    const mockFetch = vi.fn().mockImplementation(async (url, init) => {
      seenUrl = url;
      seenHeaders = init.headers;
      seenPayload = JSON.parse(init.body);
      if (ttsScenario === '401') return { ok: false, status: 401 };
      if (ttsScenario === '429') return { ok: false, status: 429 };
      if (ttsScenario === '500') return { ok: false, status: 500 };
      if (ttsScenario === 'timeout') {
        const err = new Error('Timed out');
        err.name = 'TimeoutError';
        throw err;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          request_id: 'tts_req_1',
          audios: [fakeMp3.toString('base64')],
        }),
      };
    });

    const srv = await startTestServer({
      sarvamApiKey: 'sk_tts_secret',
      fetchImpl: mockFetch,
    });
    activeServers.push(srv);

    const okRes = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'வணக்கம் அம்மா, உடனே 1930-க்கு அழைக்கவும்.' }),
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('content-type')).toBe('audio/mpeg');
    const audioBuf = Buffer.from(await okRes.arrayBuffer());
    expect(audioBuf.equals(fakeMp3)).toBe(true);

    expect(seenUrl).toBe('https://api.sarvam.ai/text-to-speech');
    expect(seenHeaders['api-subscription-key']).toBe('sk_tts_secret');
    expect(seenPayload).toEqual({
      text: 'வணக்கம் அம்மா, உடனே 1930-க்கு அழைக்கவும்.',
      language_code: 'ta-IN',
      model: 'bulbul:v4-flash',
      speaker: 'gokul_ta_narration',
      pace: 0.95,
      output_audio_codec: 'mp3',
    });

    // Empty and oversized text validation
    const emptyRes = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    expect(emptyRes.status).toBe(400);

    const tooLongRes = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'அ'.repeat(2505) }),
    });
    expect(tooLongRes.status).toBe(400);
    expect(await tooLongRes.json()).toEqual({ error: 'tts_text_too_long' });

    ttsScenario = '401';
    const r401 = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'வணக்கம்' }),
    });
    expect(r401.status).toBe(502);
    expect(await r401.json()).toEqual({ error: 'tts_auth_failed' });

    ttsScenario = '429';
    const r429 = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'வணக்கம்' }),
    });
    expect(r429.status).toBe(429);
    expect(await r429.json()).toEqual({ error: 'tts_rate_limited' });

    ttsScenario = 'timeout';
    const r504 = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'வணக்கம்' }),
    });
    expect(r504.status).toBe(504);
    expect(await r504.json()).toEqual({ error: 'tts_timeout' });
  });

  it('has zero hardcoded localhost URLs in frontend source code', () => {
    const webSrcDir = path.join(REPO_ROOT, 'src');
    const stack = [webSrcDir];
    const sourceFiles = [];
    while (stack.length) {
      const current = stack.pop();
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (/\.(js|jsx)$/.test(entry.name) && !entry.name.includes('.test.')) sourceFiles.push(full);
      }
    }
    for (const filePath of sourceFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content).not.toMatch(/localhost|127\.0\.0\.1/i);
      expect(content).not.toMatch(/SARVAM_API_KEY.*=.*['"][a-z0-9]/i);
      expect(content).not.toMatch(/import\.meta\.env\.VITE_.*KEY/i);
    }
  });
});

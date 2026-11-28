const CANDIDATE_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mp4',
  'audio/wav',
];

export function pickSupportedAudioMimeType(mediaRecorderClass = globalThis.MediaRecorder) {
  if (!mediaRecorderClass || typeof mediaRecorderClass.isTypeSupported !== 'function') {
    return '';
  }
  for (const mime of CANDIDATE_MIMES) {
    try {
      if (mediaRecorderClass.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore browser-specific MIME probe errors.
    }
  }
  return '';
}

function stopMediaStream(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Track already stopped.
    }
  }
}

/**
 * SpeechInput adapter with strict privacy and 3-tier priority:
 * 1. Sarvam Saaras v4 via our own backend (/api/transcribe) after explicit user consent & button press.
 * 2. Browser SpeechRecognition (ta-IN) fallback when supported.
 * 3. Tap-to-type text fallback in the UI when voice is unavailable.
 *
 * Audio lives only as a short in-memory Blob during upload and is never persisted.
 */
export class BrowserSpeechInput {
  constructor({
    language = 'ta-IN',
    silenceMs = 6000,
    maxMs = 15000,
    transcribeEndpoint = '/api/transcribe',
    fetchImpl = (...args) => globalThis.fetch(...args),
  } = {}) {
    this.language = language;
    this.silenceMs = silenceMs;
    this.maxMs = maxMs;
    this.transcribeEndpoint = transcribeEndpoint;
    this.fetchImpl = fetchImpl;
    this.activeSession = null;
  }

  canRecordAudio() {
    return typeof window !== 'undefined'
      && Boolean(window.navigator?.mediaDevices?.getUserMedia)
      && typeof window.MediaRecorder !== 'undefined';
  }

  canUseBrowserRecognition() {
    return typeof window !== 'undefined'
      && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  isSupported({ sttConfigured = false } = {}) {
    if (sttConfigured && this.canRecordAudio()) return true;
    return this.canUseBrowserRecognition();
  }

  stop() {
    if (this.activeSession?.stop) {
      this.activeSession.stop();
    }
  }

  cancel() {
    if (this.activeSession?.cancel) {
      this.activeSession.cancel();
    }
  }

  async listen({
    preferCloudStt = false,
    maxSeconds = Math.round(this.maxMs / 1000) || 15,
    onStateChange = null,
    onTick = null,
  } = {}) {
    if (preferCloudStt && this.canRecordAudio()) {
      return this.listenWithSaaras({ maxSeconds, onStateChange, onTick });
    }
    return this.listenWithBrowser({ onStateChange });
  }

  listenWithSaaras({ maxSeconds = 15, onStateChange = null, onTick = null } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.canRecordAudio()) {
        reject(new Error('media-recorder-not-supported'));
        return;
      }

      const limitSeconds = Math.min(30, Math.max(1, Number(maxSeconds) || 15));
      let stream = null;
      let recorder = null;
      let settled = false;
      let cancelled = false;
      let startedAt = 0;
      let maxTimer = null;
      let tickInterval = null;
      let uploadAbort = null;
      const chunks = [];

      const cleanupTimersAndTracks = () => {
        clearTimeout(maxTimer);
        clearInterval(tickInterval);
        stopMediaStream(stream);
      };

      const finishReject = (err) => {
        if (settled) return;
        settled = true;
        cleanupTimersAndTracks();
        chunks.length = 0;
        this.activeSession = null;
        reject(err instanceof Error ? err : new Error(String(err || 'speech-error')));
      };

      const finishResolve = (value) => {
        if (settled) return;
        settled = true;
        cleanupTimersAndTracks();
        chunks.length = 0;
        this.activeSession = null;
        resolve(value);
      };

      this.activeSession = {
        mode: 'saaras',
        stop: () => {
          if (recorder && recorder.state === 'recording') {
            try { recorder.stop(); } catch { /* ignore */ }
          }
        },
        cancel: () => {
          cancelled = true;
          if (uploadAbort) {
            try { uploadAbort.abort(); } catch { /* ignore */ }
          }
          if (recorder && recorder.state === 'recording') {
            try { recorder.stop(); } catch { /* ignore */ }
          }
          finishReject(new Error('cancelled'));
        },
      };

      window.navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      }).then((mediaStream) => {
        if (cancelled || settled) {
          stopMediaStream(mediaStream);
          return;
        }
        stream = mediaStream;
        const preferredMime = pickSupportedAudioMimeType(window.MediaRecorder);
        recorder = preferredMime
          ? new window.MediaRecorder(stream, { mimeType: preferredMime })
          : new window.MediaRecorder(stream);

        recorder.ondataavailable = (event) => {
          if (event?.data && event.data.size > 0 && !cancelled) {
            chunks.push(event.data);
          }
        };

        recorder.onerror = () => {
          finishReject(new Error('audio-capture'));
        };

        recorder.onstop = async () => {
          stopMediaStream(stream);
          clearTimeout(maxTimer);
          clearInterval(tickInterval);
          if (cancelled || settled) return;

          const elapsedSeconds = Math.min(
            limitSeconds,
            Math.max(0.2, Number(((Date.now() - startedAt) / 1000).toFixed(2))),
          );

          const rawMime = String(recorder.mimeType || preferredMime || 'audio/webm');
          const cleanMime = rawMime.split(';')[0].trim().toLowerCase() || 'audio/webm';
          const blob = new Blob(chunks, { type: cleanMime });
          chunks.length = 0;

          if (!blob.size) {
            finishReject(new Error('no-speech'));
            return;
          }

          onStateChange?.('processing');
          try {
            const result = await this.transcribeBlob(blob, {
              mimeType: cleanMime,
              durationSeconds: elapsedSeconds,
              registerAbort: (controller) => { uploadAbort = controller; },
            });
            const transcript = String(result.transcript || '').trim();
            if (!transcript) {
              finishReject(new Error('no-speech'));
              return;
            }
            finishResolve({
              transcript,
              confidence: 1,
              provider: 'sarvam',
              languageCode: result.languageCode || this.language,
            });
          } catch (uploadError) {
            finishReject(uploadError);
          }
        };

        startedAt = Date.now();
        onStateChange?.('recording');
        onTick?.(0, limitSeconds);

        tickInterval = setInterval(() => {
          const sec = Math.min(limitSeconds, Math.floor((Date.now() - startedAt) / 1000));
          onTick?.(sec, limitSeconds);
        }, 300);

        maxTimer = setTimeout(() => {
          if (recorder && recorder.state === 'recording') {
            try { recorder.stop(); } catch { /* ignore */ }
          }
        }, limitSeconds * 1000);

        recorder.start(250);
      }).catch((err) => {
        const name = String(err?.name || '').toLowerCase();
        if (name.includes('notallowed') || name.includes('permission')) {
          finishReject(new Error('not-allowed'));
          return;
        }
        finishReject(new Error(err?.message || 'microphone-unavailable'));
      });
    });
  }

  async transcribeBlob(blob, { mimeType = 'audio/webm', durationSeconds = 1, registerAbort = null } = {}) {
    const extMap = {
      'audio/webm': 'webm',
      'audio/ogg': 'ogg',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/mp4': 'm4a',
      'audio/m4a': 'm4a',
      'audio/mpeg': 'mp3',
      'audio/aac': 'aac',
      'audio/flac': 'flac',
    };
    const cleanMime = String(mimeType || blob?.type || 'audio/webm').split(';')[0].trim().toLowerCase();
    const ext = extMap[cleanMime] || 'webm';

    const form = new FormData();
    form.append('file', blob, `speech.${ext}`);
    form.append('duration_seconds', String(durationSeconds));

    const controller = new AbortController();
    registerAbort?.(controller);
    const timeout = setTimeout(() => controller.abort(), 22_000);

    try {
      const response = await this.fetchImpl(this.transcribeEndpoint, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `stt_http_${response.status}`);
      }

      const payload = await response.json();
      if (!payload || typeof payload.transcript !== 'string') {
        throw new Error('invalid_stt_response');
      }
      return payload;
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new Error('stt_timeout');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  listenWithBrowser({ onStateChange = null } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.canUseBrowserRecognition()) {
        reject(new Error('speech-not-supported'));
        return;
      }
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      const recognition = new Recognition();
      let settled = false;
      let cancelled = false;
      let silenceTimer;
      let maxTimer;
      recognition.lang = this.language;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(silenceTimer);
        clearTimeout(maxTimer);
        this.activeSession = null;
        try { recognition.stop(); } catch { /* already stopped */ }
        fn(value);
      };

      this.activeSession = {
        mode: 'browser',
        stop: () => {
          try { recognition.stop(); } catch { /* ignore */ }
        },
        cancel: () => {
          cancelled = true;
          try { recognition.abort?.(); } catch { /* ignore */ }
          finish(reject, new Error('cancelled'));
        },
      };

      silenceTimer = setTimeout(() => finish(reject, new Error('no-speech')), this.silenceMs);
      maxTimer = setTimeout(() => finish(reject, new Error('speech-time-limit')), this.maxMs);
      recognition.onresult = (event) => {
        if (cancelled) return;
        const result = event.results?.[event.results.length - 1]?.[0];
        const transcript = result?.transcript?.trim() || '';
        if (!transcript) return;
        finish(resolve, {
          transcript,
          confidence: Number(result.confidence || 0),
          provider: 'browser',
          languageCode: this.language,
        });
      };
      recognition.onerror = (event) => {
        if (cancelled) return;
        finish(reject, new Error(event.error || 'speech-error'));
      };
      recognition.onend = () => {
        if (!settled) finish(reject, new Error(cancelled ? 'cancelled' : 'no-speech'));
      };
      try {
        onStateChange?.('recording');
        recognition.start();
      } catch (error) {
        finish(reject, error);
      }
    });
  }
}

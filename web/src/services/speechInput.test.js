import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserSpeechInput, pickSupportedAudioMimeType } from './speechInput.js';

describe('SpeechInput adapter (Saaras v4 + Browser fallback)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('selects supported MediaRecorder MIME types safely', () => {
    const mockRecorder = {
      isTypeSupported: (mime) => mime === 'audio/mp4',
    };
    expect(pickSupportedAudioMimeType(mockRecorder)).toBe('audio/mp4');
    expect(pickSupportedAudioMimeType(null)).toBe('');
  });

  it('uses relative /api/transcribe endpoint by default and never hardcodes localhost', () => {
    const input = new BrowserSpeechInput();
    expect(input.transcribeEndpoint).toBe('/api/transcribe');
  });

  it('records audio in-memory, stops mic tracks, uploads multipart to /api/transcribe, and returns transcript', async () => {
    let stopTrackCalled = false;
    let postedUrl = null;
    let postedForm = null;

    class MockMediaRecorder {
      static isTypeSupported(mime) {
        return mime === 'audio/webm;codecs=opus';
      }

      constructor(_stream, options) {
        this.mimeType = options?.mimeType || 'audio/webm';
        this.state = 'inactive';
        this.ondataavailable = null;
        this.onstop = null;
      }

      start() {
        this.state = 'recording';
        setTimeout(() => {
          this.ondataavailable?.({ data: new Blob([new Uint8Array(128)], { type: 'audio/webm' }) });
          this.stop();
        }, 15);
      }

      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        this.onstop?.();
      }
    }

    vi.stubGlobal('window', {
      MediaRecorder: MockMediaRecorder,
      navigator: {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue({
            getTracks: () => [{ stop: () => { stopTrackCalled = true; } }],
          }),
        },
      },
    });

    const mockFetch = vi.fn().mockImplementation(async (url, init) => {
      postedUrl = url;
      postedForm = init.body;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          transcript: 'Innaiku romba tired-ah irukken',
          languageCode: 'ta-IN',
          model: 'saaras:v4',
          mode: 'codemix',
          provider: 'sarvam',
        }),
      };
    });

    const input = new BrowserSpeechInput({ fetchImpl: mockFetch });
    const stages = [];
    const res = await input.listen({
      preferCloudStt: true,
      maxSeconds: 15,
      onStateChange: (s) => stages.push(s),
    });

    expect(postedUrl).toBe('/api/transcribe');
    expect(postedForm).toBeInstanceOf(FormData);
    expect(postedForm.get('file')).toBeTruthy();
    expect(Number(postedForm.get('duration_seconds'))).toBeGreaterThan(0);
    expect(stopTrackCalled).toBe(true);
    expect(stages).toEqual(['recording', 'processing']);
    expect(res).toEqual({
      transcript: 'Innaiku romba tired-ah irukken',
      confidence: 1,
      provider: 'sarvam',
      languageCode: 'ta-IN',
    });
  });

  it('discards audio and does not upload when user cancels recording', async () => {
    let stopTrackCalled = false;
    const mockFetch = vi.fn();

    class MockMediaRecorder {
      static isTypeSupported() { return true; }

      constructor() {
        this.mimeType = 'audio/webm';
        this.state = 'inactive';
      }

      start() {
        this.state = 'recording';
      }

      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    }

    vi.stubGlobal('window', {
      MediaRecorder: MockMediaRecorder,
      navigator: {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue({
            getTracks: () => [{ stop: () => { stopTrackCalled = true; } }],
          }),
        },
      },
    });

    const input = new BrowserSpeechInput({ fetchImpl: mockFetch });
    const promise = input.listen({ preferCloudStt: true, maxSeconds: 15 });
    setTimeout(() => input.cancel(), 15);

    await expect(promise).rejects.toThrow('cancelled');
    expect(stopTrackCalled).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('falls back to browser SpeechRecognition when preferCloudStt is false', async () => {
    class MockRecognition {
      start() {
        setTimeout(() => {
          this.onresult?.({
            results: [[{ transcript: 'Vanakkam Thunai', confidence: 0.92 }]],
          });
        }, 10);
      }

      stop() {}
    }

    vi.stubGlobal('window', { SpeechRecognition: MockRecognition });
    const input = new BrowserSpeechInput();
    const res = await input.listen({ preferCloudStt: false });
    expect(res.transcript).toBe('Vanakkam Thunai');
    expect(res.provider).toBe('browser');
  });
});

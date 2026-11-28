import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserSpeechOutput } from './speechOutput.js';

describe('BrowserSpeechOutput adapter (Bulbul v4 Flash + Browser fallback)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses relative /api/speak endpoint by default', () => {
    const out = new BrowserSpeechOutput();
    expect(out.endpoint).toBe('/api/speak');
  });

  it('calls /api/speak when Bulbul TTS is configured, plays audio, supports replay/stop, and revokes object URLs', async () => {
    const createdUrls = [];
    const revokedUrls = [];
    let paused = false;

    class MockAudio {
      constructor(src) {
        this.src = src;
        this.currentTime = 0;
        this.onplay = null;
        this.onended = null;
        this.onerror = null;
      }

      play() {
        setTimeout(() => {
          this.onplay?.();
          setTimeout(() => this.onended?.(), 10);
        }, 5);
        return Promise.resolve();
      }

      pause() {
        paused = true;
      }
    }

    vi.stubGlobal('Audio', MockAudio);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn((blob) => {
        const u = `blob:thunai/${createdUrls.length + 1}-${blob.size}`;
        createdUrls.push(u);
        return u;
      }),
      revokeObjectURL: vi.fn((u) => revokedUrls.push(u)),
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/mpeg' }),
    });

    const states = [];
    const out = new BrowserSpeechOutput({
      fetchImpl: mockFetch,
      onStateChange: (s) => states.push({ ...s }),
    });
    out.setCloudTtsConfigured(true);

    const ok1 = await out.speak('வணக்கம் அம்மா, சாப்பிட்டீங்களா?');
    expect(ok1).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/speak');
    expect(createdUrls).toHaveLength(1);

    // Replay reuses the cached object URL without calling /api/speak again
    const replayed = await out.replay();
    expect(replayed).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Second speak revokes the first object URL
    await out.speak('இன்று எப்படி இருக்கீங்க?');
    expect(revokedUrls).toContain(createdUrls[0]);

    out.cleanup();
    expect(revokedUrls).toHaveLength(2);
    expect(paused || states.some((s) => s.source === 'sarvam')).toBe(true);
  });

  it('detects browser autoplay restrictions and keeps audio ready for manual Play/Replay', async () => {
    class BlockedAudio {
      constructor(src) {
        this.src = src;
      }

      play() {
        const err = new Error('play() failed because the user did not interact with the document first.');
        err.name = 'NotAllowedError';
        return Promise.reject(err);
      }

      pause() {}
    }

    vi.stubGlobal('Audio', BlockedAudio);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:thunai/blocked'),
      revokeObjectURL: vi.fn(),
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob([new Uint8Array([9, 9, 9])], { type: 'audio/mpeg' }),
    });

    const out = new BrowserSpeechOutput({ fetchImpl: mockFetch });
    out.setCloudTtsConfigured(true);

    const result = await out.speak('வணக்கம்');
    expect(result).toBe(true);
    expect(out.state.autoplayBlocked).toBe(true);
    expect(out.state.canReplay).toBe(true);
  });

  it('respects voice-response toggle when disabled', async () => {
    const mockFetch = vi.fn();
    const out = new BrowserSpeechOutput({ fetchImpl: mockFetch });
    out.setCloudTtsConfigured(true);
    out.setEnabled(false);

    const res = await out.speak('வணக்கம்');
    expect(res).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

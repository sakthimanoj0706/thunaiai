import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCompanion } from './companionFactory.js';

describe('companion and voice capability selection from /api/health', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('selects ScriptedCompanion when /api/health reports sttConfigured: false and llmConfigured: false', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'ok',
        provider: 'sarvam',
        sttConfigured: false,
        llmConfigured: false,
      }),
    });
    const result = await createCompanion(mockFetch);
    expect(result.mode).toBe('scripted');
    expect(result.companion.kind).toBe('scripted');
    expect(result.sttConfigured).toBe(false);
    expect(result.llmConfigured).toBe(false);
    expect(result.notice).toContain('scripted mode');
  });

  it('selects LLMCompanion and enables Saaras STT when /api/health reports configured', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'ok',
        provider: 'sarvam',
        sttConfigured: true,
        llmConfigured: true,
        stt: { maxSeconds: 15, model: 'saaras:v4' },
        llm: { model: 'sarvam-105b-conversations' },
      }),
    });
    const result = await createCompanion(mockFetch);
    expect(result.mode).toBe('llm');
    expect(result.companion.kind).toBe('llm');
    expect(result.sttConfigured).toBe(true);
    expect(result.sttMaxSeconds).toBe(15);
  });

  it('falls back to ScriptedCompanion when /api/health fails or is unreachable', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('network down'));
    const result = await createCompanion(mockFetch);
    expect(result.mode).toBe('scripted');
    expect(result.companion.kind).toBe('scripted');
    expect(result.sttConfigured).toBe(false);
  });
});

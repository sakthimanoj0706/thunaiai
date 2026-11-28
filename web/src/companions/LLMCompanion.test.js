import { describe, expect, it, vi, afterEach } from 'vitest';
import { LLMCompanion, validateCompanionReply } from './LLMCompanion.js';
import { ScriptedCompanion } from './ScriptedCompanion.js';

describe('LLM reply validation and companion behaviour', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('accepts a structured companion reply', () => {
    expect(validateCompanionReply({
      reply: 'Ungaloda kooda pesuradhu santhosham.',
      risk: 'none',
      reasons: [],
      next_question: 'Inniku enna nalla vishayam nadandhuchu?',
    }).risk).toBe('none');
  });

  it('rejects reassurance that calls a suspicious situation safe', () => {
    expect(() => validateCompanionReply({
      reply: 'This caller sounds safe.', risk: 'none', reasons: [], next_question: null,
    })).toThrow('unsafe_llm_reassurance');
    expect(() => validateCompanionReply({
      reply: 'இந்த அழைப்பு பாதுகாப்பானது.', risk: 'none', reasons: [], next_question: null,
    })).toThrow('unsafe_llm_reassurance');
  });

  it('rejects malformed risk values, missing replies, bad reasons and bad questions', () => {
    expect(() => validateCompanionReply(null)).toThrow('invalid_llm_json');
    expect(() => validateCompanionReply({
      reply: 123, risk: 'none', reasons: [], next_question: null,
    })).toThrow('invalid_llm_reply');
    expect(() => validateCompanionReply({
      reply: 'Vanakkam.', risk: 'safe', reasons: [], next_question: null,
    })).toThrow('invalid_llm_risk');
    expect(() => validateCompanionReply({
      reply: 'Vanakkam.', risk: 'none', reasons: 'otp', next_question: null,
    })).toThrow('invalid_llm_reasons');
    expect(() => validateCompanionReply({
      reply: 'Vanakkam.', risk: 'none', reasons: [], next_question: 42,
    })).toThrow('invalid_llm_question');
  });

  it('throws on non-OK proxy responses such as HTTP 503 key_not_set', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: 'key_not_set' }),
    }));
    const companion = new LLMCompanion('/api/chat');
    await expect(companion.reply([{ role: 'user', content: 'Vanakkam' }])).rejects.toThrow('key_not_set');
  });

  it('provides scripted fallback responses in no-key mode', async () => {
    const scripted = new ScriptedCompanion();
    expect(scripted.kind).toBe('scripted');
    expect(scripted.greet('Meena')).toContain('Meena');
    expect(scripted.greet('Meena')).toContain('AI companion');
    const res = await scripted.reply([{ role: 'user', content: 'Inniku nalla irukken' }]);
    expect(res.risk).toBe('none');
    expect(res.reply.length).toBeGreaterThan(0);
  });
});

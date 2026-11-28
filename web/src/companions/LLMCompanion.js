/**
 * LLM mode sends recent text messages only to our own relative /api/chat route.
 * The Sarvam API key is held strictly by the backend and never exposed here.
 */
export class LLMCompanion {
  constructor(endpoint = '/api/chat', fetchImpl = (...args) => globalThis.fetch(...args)) {
    this.kind = 'llm';
    this.endpoint = endpoint;
    this.fetchImpl = fetchImpl;
  }

  async reply(messages) {
    const recentMessages = Array.isArray(messages) ? messages.slice(-10) : [];
    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: recentMessages }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `LLM proxy returned ${response.status}`);
    }

    const payload = await response.json();
    return validateCompanionReply(payload);
  }
}

/** Validate model output before any part of it reaches the UI or actions. */
export function validateCompanionReply(value) {
  const allowedRisk = new Set(['none', 'possible', 'high']);
  if (!value || typeof value !== 'object') throw new Error('invalid_llm_json');
  if (typeof value.reply !== 'string' || !value.reply.trim()) throw new Error('invalid_llm_reply');
  if (!allowedRisk.has(value.risk)) throw new Error('invalid_llm_risk');
  if (!Array.isArray(value.reasons) || !value.reasons.every((item) => typeof item === 'string')) {
    throw new Error('invalid_llm_reasons');
  }
  if (value.next_question !== null && typeof value.next_question !== 'string') {
    throw new Error('invalid_llm_question');
  }
  const unsafeReassurance = /(\b(not a scam|no scam|nothing to worry|looks? safe|sounds? safe|is safe|definitely safe|completely safe|genuine caller|legitimate caller|trust this caller|trust this number|trust this message)\b|அழைப்பு பாதுகாப்பானது|இந்த அழைப்பு பாதுகாப்பானது|நபர் நம்பகமானவர்)/i;
  if (unsafeReassurance.test(value.reply)) throw new Error('unsafe_llm_reassurance');
  return {
    reply: value.reply.trim().slice(0, 1200),
    risk: value.risk,
    reasons: value.reasons.slice(0, 8),
    next_question: value.next_question ? value.next_question.trim().slice(0, 300) : null,
  };
}

import { LLMCompanion } from '../companions/LLMCompanion.js';
import { ScriptedCompanion } from '../companions/ScriptedCompanion.js';

/**
 * Choose the companion and voice capabilities from server-side /api/health.
 * If the backend is unreachable or SARVAM_API_KEY is unset, the app starts
 * cleanly in scripted mode with browser/text speech fallbacks.
 */
export async function createCompanion(fetchImpl = (...args) => globalThis.fetch(...args)) {
  try {
    const response = await fetchImpl('/api/health', { cache: 'no-store' });
    if (response.ok) {
      const health = await response.json();
      const llmConfigured = Boolean(health.llmConfigured ?? health.configured);
      const sttConfigured = Boolean(health.sttConfigured);
      const ttsConfigured = Boolean(health.ttsConfigured);
      const sttMaxSeconds = Number(health.stt?.maxSeconds) || 15;
      const ttsSpeaker = health.tts?.speaker || null;

      if (llmConfigured) {
        const activeFeatures = [
          'Sarvam-105B AI companion',
          sttConfigured ? 'Saaras v4 STT' : null,
          ttsConfigured ? 'Bulbul v4 Flash TTS' : null,
        ].filter(Boolean).join(' · ');

        return {
          companion: new LLMCompanion('/api/chat'),
          mode: 'llm',
          llmConfigured: true,
          sttConfigured,
          ttsConfigured,
          sttMaxSeconds,
          ttsSpeaker,
          notice: `${activeFeatures} active.`,
        };
      }

      return {
        companion: new ScriptedCompanion(),
        mode: 'scripted',
        llmConfigured: false,
        sttConfigured,
        ttsConfigured,
        sttMaxSeconds,
        ttsSpeaker,
        notice: sttConfigured || ttsConfigured
          ? 'Scripted mode active · Sarvam voice services available.'
          : 'AI companion key not set — running scripted mode. Set SARVAM_API_KEY on the server for Sarvam AI voice & chat.',
      };
    }
  } catch {
    // The UI must remain usable when the API service is temporarily unavailable.
  }
  return {
    companion: new ScriptedCompanion(),
    mode: 'scripted',
    llmConfigured: false,
    sttConfigured: false,
    ttsConfigured: false,
    sttMaxSeconds: 15,
    ttsSpeaker: null,
    notice: 'AI companion key not set — running scripted mode.',
  };
}

import { LLMCompanion } from '../companions/LLMCompanion.js';
import { ScriptedCompanion } from '../companions/ScriptedCompanion.js';

/**
 * Choose the companion and voice configuration from server-side /api/health.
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
      const sttMaxSeconds = Number(health.stt?.maxSeconds) || 15;

      if (llmConfigured) {
        return {
          companion: new LLMCompanion('/api/chat'),
          mode: 'llm',
          llmConfigured: true,
          sttConfigured,
          sttMaxSeconds,
          notice: sttConfigured
            ? 'Sarvam-105B AI companion & Saaras v4 Tamil/Tanglish voice active.'
            : 'Sarvam-105B AI companion active · Cloud voice unavailable (using browser/text input).',
        };
      }

      return {
        companion: new ScriptedCompanion(),
        mode: 'scripted',
        llmConfigured: false,
        sttConfigured,
        sttMaxSeconds,
        notice: sttConfigured
          ? 'Scripted mode active · Saaras v4 voice transcription available.'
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
    sttMaxSeconds: 15,
    notice: 'AI companion key not set — running scripted mode.',
  };
}

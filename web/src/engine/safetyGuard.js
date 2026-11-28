import rules from '../config/thunai.json';
import { isHarmlessContext, isNegatedMatch, normalizeTranscript } from './normalizer.js';

const HIGH_PRIORITY = new Set(['arrest', 'secrecy', 'money']);
const SIGNAL_IDS = Object.keys(rules.signals);

const MONEY_TRANSFERRED_PHRASES = [
  'panam anuppitten',
  'panam anuppiyachu',
  'panam transfer panniten',
  'panam transfer pannitten',
  'already panam transfer',
  'money already sent',
  'already transferred money',
  'i sent money',
  'i transferred money',
  'பணம் அனுப்பிவிட்டேன்',
  'பணம் அனுப்பிட்டேன்',
  'பணம் அனுப்பியாச்சு',
];

export function detectMoneyTransferred(transcript = '') {
  const normalized = normalizeTranscript(transcript);
  if (!normalized || isHarmlessContext(normalized, 'money')) return false;
  return MONEY_TRANSFERRED_PHRASES.some((phrase) => {
    const needle = normalizeTranscript(phrase);
    return needle && normalized.includes(needle) && !isNegatedMatch(transcript, phrase);
  });
}

/**
 * Always-on deterministic guard. It scans each transcript for configured
 * phrases while respecting negation and harmless context. The LLM can add
 * risk, but can never lower this result.
 */
export function inspectUtterance(transcript = '') {
  const normalized = normalizeTranscript(transcript);
  const matches = [];
  const evidence = {};

  if (!normalized) {
    return {
      flags: {},
      matches,
      risk: 'possible',
      moneyTransferred: false,
      uncertain: true,
      reason: 'empty-transcript',
    };
  }

  for (const signalId of SIGNAL_IDS) {
    if (isHarmlessContext(normalized, signalId)) {
      evidence[signalId] = [];
      continue;
    }

    const signal = rules.signals[signalId];
    const found = signal.phrases.filter((phrase) => {
      const needle = normalizeTranscript(phrase);
      return needle && normalized.includes(needle) && !isNegatedMatch(transcript, phrase);
    });

    evidence[signalId] = found;
    if (found.length > 0) matches.push(signalId);
  }

  const flags = Object.fromEntries(SIGNAL_IDS.map((id) => [id, matches.includes(id)]));
  const moneyTransferred = detectMoneyTransferred(transcript);
  if (moneyTransferred) {
    flags.money = true;
    if (!matches.includes('money')) matches.push('money');
  }

  return {
    flags,
    matches,
    evidence,
    risk: classifyFlags(flags),
    moneyTransferred,
    uncertain: false,
    reason: 'phrase-guard',
  };
}

/** Deterministic threshold rules from the Thunai product specification. */
export function classifyFlags(flags = {}) {
  const active = SIGNAL_IDS.filter((id) => flags[id] === true);
  if (active.some((id) => HIGH_PRIORITY.has(id)) || active.length >= 2) return 'high';
  if (active.length === 1) return 'possible';
  return 'none';
}

export function mergeRisk(guardRisk, llmRisk) {
  const rank = { none: 0, possible: 1, high: 2 };
  const safeGuard = rank[guardRisk] === undefined ? 'possible' : guardRisk;
  const safeLlm = rank[llmRisk] === undefined ? 'possible' : llmRisk;
  return rank[safeGuard] >= rank[safeLlm] ? safeGuard : safeLlm;
}

/** Return unanswered question IDs in the configured, predictable order. */
export function unansweredSignals(knownFlags = {}) {
  return SIGNAL_IDS.filter((id) => knownFlags[id] !== true && knownFlags[id] !== false);
}

export const signalIds = SIGNAL_IDS;

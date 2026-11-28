import { normalizeTranscript } from './normalizer.js';

/** Parse short Tamil/Tanglish yes/no replies without guessing ambiguous speech. */
export function parseYesNo(value = '') {
  const text = normalizeTranscript(value);
  if (!text) return null;
  const tokens = text.split(' ');
  const yes = new Set(['aam', 'ama', 'aama', 'yes', 'sari', 'ஆம்', 'ஆமாம்', 'ஆமா'].map((word) => normalizeTranscript(word)));
  const no = new Set(['illa', 'illai', 'illainga', 'no', 'வேண்டாம்', 'இல்லை'].map((word) => normalizeTranscript(word)));
  const hasYes = tokens.some((token) => yes.has(token));
  const hasNo = tokens.some((token) => no.has(token));
  if (hasYes && !hasNo) return 'yes';
  if (hasNo && !hasYes) return 'no';
  return null;
}

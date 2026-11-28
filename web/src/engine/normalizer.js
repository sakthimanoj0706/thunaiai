/**
 * Normalize Tamil, Tanglish and English transcripts for phrase matching.
 * This prepares text conservatively without guessing beyond explicit cues.
 */
export function normalizeTranscript(value = '') {
  return String(value)
    .normalize('NFKC')
    .toLocaleLowerCase('en-IN')
    .replace(/[’‘`]/g, "'")
    .replace(/[‐‑‒–—-]/g, ' ')
    .replace(/[.,!?;:()[\]{}"“”]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CLAUSE_SPLIT_RE = /[.,!?;:]+|\b(?:aana|aanaa|aanaal|but|however)\b|(?:^|\s)(?:ஆனால்|ஆனா)(?:\s|$)/i;
const DENIAL_BEFORE_RE = /\b(not|never|don't|dont|didn't|didnt|no one|nobody|yaarum|not asking|not asked)\b/;
const TAMIL_DENIAL_BEFORE_RE = /(?:^|\s)(யாரும்|எவரும்|ஒருவரும்)(?:\s|$)/;
const DENIAL_AFTER_RE = /\b(illai|illa|illai nu|sollala|kekkala|kekala|mirattala|anuppala|maatten|not|wasn't|wasnt)\b/;
const TAMIL_DENIAL_AFTER_RE = /(?:^|\s)(இல்லை|சொல்லவில்லை|கேட்கவில்லை|மிரட்டவில்லை|அனுப்பவில்லை|மாட்டேன்)(?:\s|$)/;

const MEDIA_AWARENESS_RE = /\b(news|tv|newspaper|paper|movie|padam|film|article|youtube|awareness)\b|(?:^|\s)(செய்தி|செய்தியில்|டிவி|படம்)(?:\s|$)/;
const DIRECT_CONTACT_CUE_RE = /\b(call|called|phone|caller|kettaanga|ketaanga|kettaaru|ketaaru|kekkaraanga|kekkuraanga|mirattinaanga|sonnaanga|solraanga|anuppu|anuppitten|enakku|unga)\b|(?:^|\s)(அழைப்பு|போன்|கேட்டார்கள்|கேட்டார்|மிரட்டினார்கள்|சொன்னார்கள்|எனக்கு)(?:\s|$)/;
const PROTECTIVE_CREDENTIAL_ADVICE_RE = /\b(otp|pin|password|cvv)\b.*(yaarukkum|yarukkum|solla koodadhu|sollaadhe|share panna koodadhu)|(?:ஓடிபி|பாஸ்வேர்ட்).*(?:யாருக்கும்|யாரிடமும்)/;

function isSpanNegated(clause, index, targetLength) {
  const before = clause.slice(Math.max(0, index - 36), index);
  const after = clause.slice(index + targetLength, index + targetLength + 26);
  return DENIAL_BEFORE_RE.test(before)
    || TAMIL_DENIAL_BEFORE_RE.test(before)
    || DENIAL_AFTER_RE.test(after)
    || TAMIL_DENIAL_AFTER_RE.test(after);
}

/**
 * Avoid matching a phrase when every clause occurrence in the text is explicitly negated.
 * Splitting on punctuation and contrast conjunctions ("aana", "but", "ஆனால்") prevents a
 * negation in an earlier/later clause from masking an unnegated threat in another clause.
 */
export function isNegatedMatch(text, phrase) {
  const target = normalizeTranscript(phrase);
  if (!target) return false;

  const rawClauses = String(text || '').split(CLAUSE_SPLIT_RE);
  let foundAny = false;

  for (const rawClause of rawClauses) {
    const clause = normalizeTranscript(rawClause);
    if (!clause) continue;
    let searchFrom = 0;
    while (searchFrom <= clause.length) {
      const index = clause.indexOf(target, searchFrom);
      if (index < 0) break;
      foundAny = true;
      if (!isSpanNegated(clause, index, target.length)) {
        return false;
      }
      searchFrom = index + target.length;
    }
  }
  return foundAny;
}

/**
 * Filter harmless everyday contexts (such as reading about scams in the news or
 * repeating protective advice like "never share OTP with anyone") when there is
 * no active caller demand or threat directed at the user.
 */
export function isHarmlessContext(text, signalId = '') {
  const normalized = normalizeTranscript(text);
  if (!normalized) return false;

  if (signalId === 'secrecy' && PROTECTIVE_CREDENTIAL_ADVICE_RE.test(normalized) && !/\b(call|police|cbi|arrest|case|family kitta)\b/.test(normalized)) {
    return true;
  }

  if (MEDIA_AWARENESS_RE.test(normalized) && !DIRECT_CONTACT_CUE_RE.test(normalized)) {
    return true;
  }

  return false;
}

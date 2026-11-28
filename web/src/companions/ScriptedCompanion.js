import rules from '../config/thunai.json';

/**
 * Scripted mode is a genuine no-key experience, not a fake LLM response.
 * It provides warm daily check-ins and deterministic, clearly labelled guidance.
 */
export class ScriptedCompanion {
  constructor() {
    this.kind = 'scripted';
    this.replyIndex = 0;
  }

  greet(parentName = 'Amma') {
    return rules.companion.greeting.replace('{name}', parentName || 'Amma');
  }

  dailyQuestion(index = 0) {
    return rules.companion.dailyQuestions[index] || rules.companion.dailyQuestions[2];
  }

  async reply(messages = []) {
    const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user');
    const text = String(lastUserMessage?.content || '').trim();
    if (!text) {
      return {
        reply: 'Konjam puriyala. Innoru thadava porumaiya sollunga.',
        risk: 'none',
        reasons: [],
        next_question: null,
      };
    }

    const lower = text.toLowerCase();
    if (/\b(tired|asathi|sorgu|sorvu|weak|தலைவலி|சோர்வு)\b/.test(lower)) {
      return {
        reply: 'Aiyo, romba tired-ah irukkeengala? Konjam thanni kudichittu rest edunga.',
        risk: 'none',
        reasons: [],
        next_question: 'Inniku neraathukku saaptingala?',
      };
    }
    if (/\b(saapten|sapten|saapitten|had food|ate|சாப்பிட்டேன்)\b/.test(lower)) {
      return {
        reply: 'Romba santhosham! Neraathukku saapiduradhu udambukku nalladhu.',
        risk: 'none',
        reasons: [],
        next_question: 'Inniku veetla ellarum eppadi irukkaanga?',
      };
    }
    if (/\b(nalla irukken|fine|good|happy|santhosham|நல்லா இருக்கேன்)\b/.test(lower)) {
      return {
        reply: 'Adha kekka romba santhoshama irukku!',
        risk: 'none',
        reasons: [],
        next_question: 'Inniku enna vishesham?',
      };
    }

    const reply = rules.companion.fallbackReplies[this.replyIndex % rules.companion.fallbackReplies.length];
    this.replyIndex += 1;
    return { reply, risk: 'none', reasons: [], next_question: null };
  }

  safetyAcknowledgement() {
    return 'Neenga sonnadha ketten. Unga safety mukkiyam. Konjam details sollunga.';
  }
}

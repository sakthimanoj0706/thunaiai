/**
 * Fixed safety lines may use locally supplied MP3 clips. If a clip is absent,
 * fall back to a browser Tamil voice. Text remains visible in all cases.
 */
export class BrowserSpeechOutput {
  constructor() {
    this.language = 'ta-IN';
  }

  async speak(text, clipKey = null) {
    if (!text) return false;
    if (clipKey && await this.playClip(clipKey)) return true;
    return this.speakWithBrowser(text);
  }

  playClip(clipKey) {
    return new Promise((resolve) => {
      if (typeof Audio === 'undefined') return resolve(false);
      const audio = new Audio(`/audio/${clipKey}.mp3`);
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 1800);
      audio.onplaying = () => clearTimeout(timer);
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      audio.play().then(() => {}).catch(() => finish(false));
    });
  }

  speakWithBrowser(text) {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
        return resolve(false);
      }
      const findTamilVoice = () => {
        const voices = window.speechSynthesis.getVoices();
        return voices.find((voice) => voice.lang?.toLowerCase() === 'ta-in')
          || voices.find((voice) => voice.lang?.toLowerCase().startsWith('ta-'))
          || voices.find((voice) => voice.lang?.toLowerCase() === 'ta');
      };

      const startSpeaking = (tamilVoice) => {
        if (!tamilVoice) return resolve(false);
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ta-IN';
        utterance.voice = tamilVoice;
        utterance.rate = 0.88;
        utterance.pitch = 1;
        utterance.onend = () => resolve(true);
        utterance.onerror = () => resolve(false);
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      };

      const immediate = findTamilVoice();
      if (immediate || window.speechSynthesis.getVoices().length > 0) {
        return startSpeaking(immediate);
      }

      // Some browsers populate speechSynthesis voices asynchronously on first load.
      let settled = false;
      const onVoices = () => {
        if (settled) return;
        settled = true;
        clearTimeout(waitTimer);
        window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
        startSpeaking(findTamilVoice());
      };
      const waitTimer = setTimeout(onVoices, 250);
      window.speechSynthesis.addEventListener?.('voiceschanged', onVoices, { once: true });
    });
  }
}

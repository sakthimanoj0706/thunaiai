/**
 * SpeechOutput adapter supporting:
 * 1. Sarvam Bulbul v4 Flash via relative POST /api/speak when configured.
 * 2. Optional locally supplied MP3 prompt clips in /audio/<clipKey>.mp3.
 * 3. Browser speechSynthesis (ta-IN) fallback.
 *
 * Includes Replay, Stop, Voice Response Toggle, object URL cleanup, and
 * autoplay-restriction recovery. Text always remains visible.
 */
export class BrowserSpeechOutput {
  constructor({
    endpoint = '/api/speak',
    fetchImpl = (...args) => globalThis.fetch(...args),
    onStateChange = null,
  } = {}) {
    this.language = 'ta-IN';
    this.endpoint = endpoint;
    this.fetchImpl = fetchImpl;
    this.onStateChange = onStateChange;
    this.cloudTtsConfigured = false;
    this.enabled = true;
    this.currentAudio = null;
    this.currentObjectUrl = null;
    this.lastText = '';
    this.lastClipKey = null;
    this.state = {
      playing: false,
      loading: false,
      canReplay: false,
      autoplayBlocked: false,
      source: null,
    };
  }

  setState(patch) {
    this.state = { ...this.state, ...patch };
    this.onStateChange?.(this.state);
  }

  setCloudTtsConfigured(configured) {
    this.cloudTtsConfigured = Boolean(configured);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.stop();
    }
  }

  revokeCurrentObjectUrl() {
    if (this.currentObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(this.currentObjectUrl);
      } catch {
        // Ignore revoke errors.
      }
    }
    this.currentObjectUrl = null;
  }

  stop() {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // Ignore audio stop errors.
      }
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancel errors.
      }
    }
    this.setState({ playing: false, loading: false });
  }

  cleanup() {
    this.stop();
    this.revokeCurrentObjectUrl();
  }

  async replay() {
    if (this.currentObjectUrl && typeof Audio !== 'undefined') {
      return this.playObjectUrl(this.currentObjectUrl, 'sarvam');
    }
    if (this.lastText) {
      const wasEnabled = this.enabled;
      this.enabled = true;
      const ok = await this.speak(this.lastText, this.lastClipKey);
      this.enabled = wasEnabled;
      return ok;
    }
    return false;
  }

  async speak(text, clipKey = null) {
    const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleanText) return false;

    this.lastText = cleanText;
    this.lastClipKey = clipKey;
    this.setState({ canReplay: true, autoplayBlocked: false });

    if (!this.enabled) {
      return true;
    }

    this.stop();

    if (this.cloudTtsConfigured) {
      const cloudResult = await this.speakWithSarvam(cleanText);
      if (cloudResult.ok || cloudResult.autoplayBlocked) {
        return true;
      }
    }

    if (clipKey && await this.playClip(clipKey)) {
      return true;
    }

    return this.speakWithBrowser(cleanText);
  }

  async speakWithSarvam(text) {
    if (typeof Audio === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return { ok: false, autoplayBlocked: false };
    }

    this.setState({ loading: true, playing: false, source: 'sarvam' });
    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 2500) }),
      });

      if (!response.ok) {
        this.setState({ loading: false, playing: false });
        return { ok: false, autoplayBlocked: false };
      }

      const blob = await response.blob();
      if (!blob || !blob.size) {
        this.setState({ loading: false, playing: false });
        return { ok: false, autoplayBlocked: false };
      }

      this.revokeCurrentObjectUrl();
      const objectUrl = URL.createObjectURL(blob);
      this.currentObjectUrl = objectUrl;
      this.setState({ loading: false, canReplay: true });

      const played = await this.playObjectUrl(objectUrl, 'sarvam');
      return { ok: played, autoplayBlocked: this.state.autoplayBlocked };
    } catch {
      this.setState({ loading: false, playing: false });
      return { ok: false, autoplayBlocked: false };
    }
  }

  playObjectUrl(objectUrl, source = 'sarvam') {
    return new Promise((resolve) => {
      if (typeof Audio === 'undefined' || !objectUrl) {
        resolve(false);
        return;
      }

      const audio = new Audio(objectUrl);
      this.currentAudio = audio;
      let settled = false;

      const finish = (ok, blocked = false) => {
        if (settled) return;
        settled = true;
        if (this.currentAudio === audio) {
          this.currentAudio = null;
        }
        this.setState({
          playing: false,
          loading: false,
          autoplayBlocked: blocked,
          canReplay: true,
          source,
        });
        resolve(ok);
      };

      audio.onplay = () => {
        this.setState({ playing: true, loading: false, autoplayBlocked: false, source });
      };
      audio.onended = () => finish(true, false);
      audio.onerror = () => finish(false, false);

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch((err) => {
          const isAutoplayBlock = err?.name === 'NotAllowedError' || /notallowed|user.*interact|autoplay/i.test(String(err?.message || ''));
          finish(false, isAutoplayBlock);
        });
      }
    });
  }

  playClip(clipKey) {
    return new Promise((resolve) => {
      if (typeof Audio === 'undefined') return resolve(false);
      const audio = new Audio(`/audio/${clipKey}.mp3`);
      this.currentAudio = audio;
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.currentAudio === audio) this.currentAudio = null;
        this.setState({ playing: false, loading: false, source: ok ? 'clip' : null });
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 1800);
      audio.onplaying = () => {
        clearTimeout(timer);
        this.setState({ playing: true, loading: false, source: 'clip' });
      };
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
        utterance.onstart = () => this.setState({ playing: true, loading: false, source: 'browser' });
        utterance.onend = () => {
          this.setState({ playing: false, loading: false, source: 'browser' });
          resolve(true);
        };
        utterance.onerror = () => {
          this.setState({ playing: false, loading: false });
          resolve(false);
        };
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      };

      const immediate = findTamilVoice();
      if (immediate || window.speechSynthesis.getVoices().length > 0) {
        return startSpeaking(immediate);
      }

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

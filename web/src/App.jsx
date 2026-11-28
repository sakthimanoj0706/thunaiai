import React, { useEffect, useMemo, useRef, useState } from 'react';
import rules from './config/thunai.json';
import { ScriptedCompanion } from './companions/ScriptedCompanion.js';
import { createCompanion } from './services/companionFactory.js';
import { BrowserSpeechInput } from './services/speechInput.js';
import { BrowserSpeechOutput } from './services/speechOutput.js';
import { loadProfile, saveProfile, isValidPhone } from './services/storage.js';
import { buildCallUrl, build1930Url, buildSmsUrl, buildWhatsAppUrl } from './services/actions.js';
import { classifyFlags, inspectUtterance, mergeRisk } from './engine/safetyGuard.js';
import { parseYesNo } from './engine/answers.js';
import './styles.css';

const EMPTY_FLAGS = () => ({ authority: undefined, arrest: undefined, secrecy: undefined, money: undefined, video: undefined });
const RISK_ORDER = { none: 0, possible: 1, high: 2 };

export const DEMO_SCENARIOS = [
  {
    id: 'everyday',
    badge: 'Scenario A · Everyday companion',
    title: 'Everyday tiredness & care',
    utterance: 'Innaiku romba tired-ah irukken.',
    description: 'Normal Tamil/Tanglish chat — warm reply, no scam warning.',
  },
  {
    id: 'police-otp',
    badge: 'Scenario B · Suspicious police call',
    title: 'Police impersonation + OTP demand',
    utterance: 'Oru person phone panni police-nu solli OTP kettaaru.',
    description: 'Independent Safety Guard raises HIGH WARNING and guides safely.',
  },
  {
    id: 'money-sent',
    badge: 'Scenario C · Money already transferred',
    title: 'Financial loss emergency (1930)',
    utterance: 'Avanga sonnadha nambi naan already panam transfer panniten.',
    description: 'Calm, non-judgmental reply with immediate 1930 & bank guidance.',
  },
];

function strongerRisk(a, b) {
  return RISK_ORDER[a] >= RISK_ORDER[b] ? a : b;
}

function buildFollowUpQueue(flags, preferredQuestion = null) {
  const ids = ['arrest', 'money', 'secrecy', 'video', 'authority'];
  const queue = ids.filter((id) => flags[id] === undefined)
    .map((id) => ({ id, text: rules.questions[id] }));
  // A contextual LLM question is accepted only when its topic maps to a
  // known signal, so the answer updates the correct guard category.
  if (preferredQuestion) {
    const text = preferredQuestion.toLowerCase();
    const topic = text.match(/arrest|case|கைது|வழக்கு/) ? 'arrest'
      : text.match(/otp|money|panam|bank|பணம்|ஓடிபி/) ? 'money'
      : text.match(/family|secret|solla|குடும்பம்|சொல்ல/) ? 'secrecy'
      : text.match(/video|disconnect|வீடியோ|அழைப்பு/) ? 'video'
      : text.match(/police|cbi|officer|போலீஸ்|சிபிஐ/) ? 'authority' : null;
    const index = topic ? queue.findIndex((item) => item.id === topic) : -1;
    if (index >= 0) queue.unshift({ ...queue.splice(index, 1)[0], text: preferredQuestion });
  }
  return queue.slice(0, 2);
}

function getTamilQuestion(id, contactName = '') {
  if (id === 'familyConsent') return rules.questions.familyConsent.replace('{name}', contactName || 'trusted contact');
  return rules.questions[id] || 'Konjam innum details solla mudiyumaa?';
}

function RiskBadge({ risk }) {
  const labels = { high: 'HIGH WARNING', possible: 'POSSIBLE WARNING', none: 'NO WARNING SIGNS FOUND' };
  return <span className={`risk-badge risk-${risk}`}>{labels[risk] || 'POSSIBLE WARNING'}</span>;
}

function SetupModal({ profile, onSave, onClose }) {
  const [form, setForm] = useState(profile);
  const [error, setError] = useState('');
  const update = (event) => setForm((old) => ({ ...old, [event.target.name]: event.target.value }));
  const submit = (event) => {
    event.preventDefault();
    if (!form.parentName.trim() || !form.contactName.trim()) return setError('Parent and trusted contact names are required.');
    if (!isValidPhone(form.whatsapp)) return setError('Enter a valid phone number with country code, for example +919876543210.');
    return onSave(form);
  };
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="setup-modal" onSubmit={submit} aria-label="Family setup">
        <div className="modal-heading">
          <span className="eyebrow">FAMILY SETUP</span>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close setup">×</button>
        </div>
        <h2>Thunai setup</h2>
        <p className="muted">Save one trusted contact on this device. Conversation text and voice are never saved.</p>
        <label>
          Parent&apos;s name
          <input name="parentName" value={form.parentName} onChange={update} placeholder="Example: Amma" required />
        </label>
        <label>
          Trusted contact name
          <input name="contactName" value={form.contactName} onChange={update} placeholder="Example: Karthik" required />
        </label>
        <label>
          WhatsApp number with country code
          <input name="whatsapp" value={form.whatsapp} onChange={update} placeholder="+919876543210" inputMode="tel" required />
        </label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>Cancel</button>
          <button className="button button-primary" type="submit">Save details</button>
        </div>
      </form>
    </div>
  );
}

function VoicePrivacyModal({ maxSeconds, onAccept, onDecline }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="setup-modal" role="dialog" aria-modal="true" aria-label="Voice transcription privacy consent">
        <div className="modal-heading">
          <span className="eyebrow">VOICE PRIVACY NOTICE</span>
          <button type="button" className="icon-button" onClick={onDecline} aria-label="Close voice consent">×</button>
        </div>
        <h2>குரல் வழி அனுமதி · Voice input consent</h2>
        <p className="tamil-modal-copy">
          நீங்கள் பேசும் குறுகிய குரல் பதிவு (அதிகபட்சம் {maxSeconds} விநாடிகள்) எழுத்தாக மாற்றுவதற்காக மட்டும்
          Sarvam AI (Saaras v4) கிளவுட் சேவைக்கு பாதுகாப்பாக அனுப்பப்படும்.
        </p>
        <p className="muted">
          Your short voice clip (up to {maxSeconds} seconds) is sent through Thunai&apos;s server to Sarvam AI&apos;s cloud
          solely for Tamil/Tanglish speech-to-text transcription. Audio clips and transcripts are never saved to disk or
          localStorage, and you can stop using voice input at any time.
        </p>
        <div className="modal-actions modal-actions-stacked">
          <button type="button" className="button button-primary" onClick={onAccept}>
            ஏற்கிறேன், பேசலாம் · Allow cloud voice
          </button>
          <button type="button" className="button button-secondary" onClick={onDecline}>
            வேண்டாம், தட்டச்சு / உலாவி வழி · Use browser or text instead
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [profile, setProfile] = useState(() => loadProfile());
  const [companion, setCompanion] = useState(() => new ScriptedCompanion());
  const [mode, setMode] = useState('scripted');
  const [sttConfigured, setSttConfigured] = useState(false);
  const [ttsConfigured, setTtsConfigured] = useState(false);
  const [ttsSpeaker, setTtsSpeaker] = useState(null);
  const [sttMaxSeconds, setSttMaxSeconds] = useState(15);
  const [modeNotice, setModeNotice] = useState('AI companion key not set — running scripted mode.');
  const [phase, setPhase] = useState('home');
  const [voiceStage, setVoiceStage] = useState('ready'); // ready | recording | processing | received | thinking | response | unavailable
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceConsent, setVoiceConsent] = useState('unset'); // unset | granted | declined
  const [showVoiceConsentModal, setShowVoiceConsentModal] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [ttsState, setTtsState] = useState({
    playing: false,
    loading: false,
    canReplay: false,
    autoplayBlocked: false,
    source: null,
  });
  const [prompt, setPrompt] = useState('Press the button and talk to Thunai.');
  const [reply, setReply] = useState('Vanakkam. Naan Thunai, unga AI companion. En kooda Tamil-la pesalaam.');
  const [transcript, setTranscript] = useState('');
  const [transcriptConfidence, setTranscriptConfidence] = useState(0);
  const [transcriptProvider, setTranscriptProvider] = useState('');
  const [confirmKind, setConfirmKind] = useState('transcript');
  const [listeningPurpose, setListeningPurpose] = useState('chat');
  const [pendingSpokenAnswer, setPendingSpokenAnswer] = useState(null);
  const [dailyIndex, setDailyIndex] = useState(0);
  const [sessionMessages, setSessionMessages] = useState([]);
  const [flags, setFlags] = useState(EMPTY_FLAGS);
  const [guardRisk, setGuardRisk] = useState('none');
  const [llmRisk, setLlmRisk] = useState('none');
  const [finalRisk, setFinalRisk] = useState('none');
  const [reasons, setReasons] = useState([]);
  const [followUps, setFollowUps] = useState([]);
  const [followUpIndex, setFollowUpIndex] = useState(0);
  const [moneyTransferred, setMoneyTransferred] = useState(null);
  const [consentState, setConsentState] = useState('not-asked');
  const [showSetup, setShowSetup] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [tapOnly, setTapOnly] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);
  const [speechFailures, setSpeechFailures] = useState(0);
  const [noSpeechPrompted, setNoSpeechPrompted] = useState(false);

  const speechInput = useMemo(() => new BrowserSpeechInput(), []);
  const speechOutput = useMemo(
    () => new BrowserSpeechOutput({ onStateChange: (next) => setTtsState(next) }),
    [],
  );
  const sessionGuardRisk = useRef('none');
  const activeQuestionRef = useRef(rules.companion.dailyQuestions[0]);
  const pendingListenPurposeRef = useRef(null);

  useEffect(() => {
    let alive = true;
    createCompanion().then((result) => {
      if (!alive) return;
      setCompanion(result.companion);
      setMode(result.mode);
      setSttConfigured(Boolean(result.sttConfigured));
      setTtsConfigured(Boolean(result.ttsConfigured));
      setTtsSpeaker(result.ttsSpeaker || null);
      setSttMaxSeconds(result.sttMaxSeconds || 15);
      setModeNotice(result.notice);
      speechOutput.setCloudTtsConfigured(Boolean(result.ttsConfigured));
    });
    return () => {
      alive = false;
      speechOutput.cleanup();
    };
  }, [speechOutput]);

  // Ctrl+Shift+D toggles diagnostics; the panel is hidden for ordinary users.
  useEffect(() => {
    const onKey = (event) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        setShowDebug((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const canUseCloudVoice = sttConfigured && voiceConsent === 'granted' && speechInput.canRecordAudio();

  const toggleVoiceOutput = () => {
    setVoiceOutputEnabled((prev) => {
      const next = !prev;
      speechOutput.setEnabled(next);
      return next;
    });
  };

  const speak = async (text, clipKey = null) => {
    setReply(text);
    const spoken = await speechOutput.speak(text, clipKey);
    if (!spoken && voiceOutputEnabled) {
      setNotice((prev) => prev || 'Tamil voice playback is unavailable on this device. Large Tamil text and buttons remain active.');
    }
  };

  // Start a short daily check-in; only this session's messages stay in memory.
  const startDailySession = async () => {
    setSessionMessages([]);
    setFlags(EMPTY_FLAGS());
    setGuardRisk('none');
    setLlmRisk('none');
    setFinalRisk('none');
    setReasons([]);
    setDailyIndex(0);
    setMoneyTransferred(null);
    setSpeechFailures(0);
    setNoSpeechPrompted(false);
    const anyVoiceSupported = speechInput.isSupported({ sttConfigured: sttConfigured && voiceConsent !== 'declined' });
    setTapOnly(!anyVoiceSupported);
    setShowTextBox(!anyVoiceSupported);
    setVoiceStage(anyVoiceSupported ? 'ready' : 'unavailable');
    if (!anyVoiceSupported) {
      setNotice('Indha browser-la speech recognition support illa. Keela irukkura text/button fallback use pannunga.');
    } else {
      setNotice('');
    }
    setConsentState('not-asked');
    sessionGuardRisk.current = 'none';
    setPhase('chat');
    const scripted = companion instanceof ScriptedCompanion;
    const greeting = scripted
      ? companion.greet(profile.parentName || 'Amma')
      : `வணக்கம் ${profile.parentName || 'Amma'}. நான் துணை (Thunai), உங்கள் AI தோழன். உங்களுடன் தமிழ்ல பேசலாம்.`;
    activeQuestionRef.current = rules.companion.dailyQuestions[0];
    setPrompt(rules.companion.dailyQuestions[0]);
    await speak(`${greeting} ${rules.companion.dailyQuestions[0]}`, 'greeting');
  };

  const runVoiceCapture = async (purposeOverride = null, forceCloud = null) => {
    if (busy) return;
    const useCloud = forceCloud !== null ? forceCloud : canUseCloudVoice;
    const canBrowser = speechInput.canUseBrowserRecognition();

    if (!useCloud && !canBrowser) {
      setTapOnly(true);
      setShowTextBox(true);
      setVoiceStage('unavailable');
      setNotice('Indha browser-la voice input support illa. Keela irukkura text/button fallback use pannunga.');
      return;
    }

    const purposeAtStart = purposeOverride || (phase === 'home' ? 'chat' : phase);
    setBusy(true);
    setListeningPurpose(purposeAtStart);
    setRecordingSeconds(0);
    setPhase('listening');
    setVoiceStage('recording');
    setNotice(
      useCloud
        ? `Recording up to ${sttMaxSeconds}s for Sarvam Saaras v4 transcription. Press Stop when done.`
        : 'Listening via browser speech recognition only after your button press.',
    );

    const handleCaptureSuccess = async (result) => {
      setTranscript(result.transcript);
      setTranscriptConfidence(result.confidence);
      setTranscriptProvider(result.provider || (useCloud ? 'sarvam' : 'browser'));
      setVoiceStage('received');

      if (result.provider === 'browser' && result.confidence > 0 && result.confidence < 0.45) {
        setSpeechFailures((old) => {
          const next = old + 1;
          if (next >= 2) {
            setTapOnly(true);
            setShowTextBox(true);
          }
          return next;
        });
        setNotice('Speech confidence is low. Please confirm the text or repeat slowly.');
      } else {
        setSpeechFailures(0);
      }

      setConfirmKind(['followup', 'moneyCheck', 'consent'].includes(purposeAtStart) ? 'yesno' : 'transcript');
      setPhase('confirm');
      setPrompt('Neenga sonnathu sariyaa?');
      await speechOutput.speak('நீங்கள் சொன்னது சரியா?');
    };

    try {
      const result = await speechInput.listen({
        preferCloudStt: useCloud,
        maxSeconds: sttMaxSeconds,
        onStateChange: (nextStage) => {
          if (nextStage === 'recording') setVoiceStage('recording');
          if (nextStage === 'processing') setVoiceStage('processing');
        },
        onTick: (sec) => setRecordingSeconds(sec),
      });
      await handleCaptureSuccess(result);
    } catch (error) {
      const code = String(error?.message || '');
      if (code === 'cancelled') {
        setVoiceStage('ready');
        setNotice('Recording cancelled. No audio was sent.');
        setPhase(purposeAtStart || 'chat');
        return;
      }

      if (useCloud && code !== 'not-allowed' && code !== 'no-speech') {
        setShowTextBox(true);
        setVoiceStage(canBrowser ? 'ready' : 'unavailable');
        setNotice(
          canBrowser
            ? 'Sarvam cloud voice is temporarily unavailable. You can retry with browser speech or type below.'
            : 'Sarvam cloud voice is temporarily unavailable. Please use the text box or buttons below.',
        );
        if (!canBrowser) setTapOnly(true);
        setPhase(purposeAtStart || 'chat');
        return;
      }

      if (code === 'not-allowed') {
        setTapOnly(true);
        setShowTextBox(true);
        setVoiceStage('unavailable');
        setNotice('Microphone permission was denied. You can continue comfortably using text input and buttons below.');
      } else if (code === 'no-speech') {
        setVoiceStage('ready');
        setNotice('Naan kekkren, pesunga. Illa keela irukkura text/buttons use pannalaam.');
        if (!noSpeechPrompted) {
          setNoSpeechPrompted(true);
          await speechOutput.speak('நான் கேட்கிறேன், பேசுங்கள்', 'no-speech');
        }
      } else {
        setVoiceStage('ready');
        setNotice('Sariya kekkala, konjam amaidhiyaana idathula innoru thadava sollunga. Text & buttons available.');
        await speechOutput.speak('சரியாகக் கேட்கவில்லை, இன்னொரு தடவை பொறுமையாகச் சொல்லுங்கள்', 'repeat');
      }

      setSpeechFailures((old) => {
        const next = old + 1;
        if (next >= 2) {
          setTapOnly(true);
          setShowTextBox(true);
        }
        return next;
      });
      setPhase(purposeAtStart || 'chat');
    } finally {
      setBusy(false);
    }
  };

  // Every microphone session begins from an explicit user button press.
  const beginListening = async () => {
    if (busy) return;
    const purposeAtStart = phase === 'home' ? 'chat' : phase;

    if (sttConfigured && voiceConsent === 'unset' && speechInput.canRecordAudio()) {
      pendingListenPurposeRef.current = purposeAtStart;
      setShowVoiceConsentModal(true);
      return;
    }

    await runVoiceCapture(purposeAtStart, canUseCloudVoice);
  };

  const acceptVoiceConsent = async () => {
    setVoiceConsent('granted');
    setShowVoiceConsentModal(false);
    const targetPurpose = pendingListenPurposeRef.current || 'chat';
    pendingListenPurposeRef.current = null;
    await runVoiceCapture(targetPurpose, true);
  };

  const declineVoiceConsent = () => {
    setVoiceConsent('declined');
    setShowVoiceConsentModal(false);
    pendingListenPurposeRef.current = null;
    const canBrowser = speechInput.canUseBrowserRecognition();
    if (!canBrowser) {
      setTapOnly(true);
      setShowTextBox(true);
      setVoiceStage('unavailable');
    } else {
      setShowTextBox(true);
    }
    setNotice('Cloud voice upload disabled. Audio will not be sent to Sarvam; use browser speech or type below.');
  };

  const stopUsingCloudVoice = () => {
    if (phase === 'listening') {
      speechInput.cancel();
    }
    setVoiceConsent('declined');
    setShowTextBox(true);
    if (!speechInput.canUseBrowserRecognition()) {
      setTapOnly(true);
      setVoiceStage('unavailable');
    }
    setNotice('Stopped cloud voice input. Audio will no longer be sent to Sarvam.');
  };

  // Use LLM mode when configured; any proxy/provider failure returns cleanly to scripted mode without fabricated AI replies.
  const callCompanion = async (newMessages) => {
    try {
      return await companion.reply(newMessages);
    } catch {
      const fallback = new ScriptedCompanion();
      setCompanion(fallback);
      setMode('scripted');
      setModeNotice('Sarvam AI companion unavailable — continuing safely in scripted mode.');
      setNotice('AI companion service is temporarily unavailable. Continuing with Thunai scripted guidance and Safety Guard.');
      return fallback.reply(newMessages);
    }
  };

  // Run the deterministic guard on each confirmed utterance and keep risk monotonic.
  const updateGuardFromText = (text, baseFlags = flags, baseReasons = reasons) => {
    const inspected = inspectUtterance(text);
    const combined = { ...baseFlags };
    Object.entries(inspected.flags).forEach(([key, value]) => {
      if (value) combined[key] = true;
    });
    setFlags(combined);
    const classified = classifyFlags(combined);
    sessionGuardRisk.current = strongerRisk(sessionGuardRisk.current, classified);
    setGuardRisk(sessionGuardRisk.current);
    setReasons([...new Set([...baseReasons, ...inspected.matches])]);
    return { inspected, combined };
  };

  // Main conversation turn: guard first, companion second, then monotonic risk merge.
  const handleConfirmedUtterance = async (text, options = {}) => {
    const trimmed = String(text || '').trim();
    if (!trimmed) return;
    setBusy(true);
    setVoiceStage('thinking');
    setTranscript(trimmed);

    const baseFlags = options.freshSession ? EMPTY_FLAGS() : flags;
    const baseReasons = options.freshSession ? [] : reasons;
    const baseHistory = options.freshSession ? [] : sessionMessages;
    const baseFinalRisk = options.freshSession ? 'none' : finalRisk;
    if (options.freshSession) {
      sessionGuardRisk.current = 'none';
      setGuardRisk('none');
      setLlmRisk('none');
      setFinalRisk('none');
      setMoneyTransferred(null);
      setConsentState('not-asked');
    }

    const { inspected, combined: combinedFlags } = updateGuardFromText(trimmed, baseFlags, baseReasons);
    const nextMessages = [...baseHistory, { role: 'user', content: trimmed }].slice(-12);
    setSessionMessages(nextMessages);

    const companionResult = await callCompanion(nextMessages);
    const modelRisk = companionResult?.risk || 'none';
    setLlmRisk(modelRisk);
    if (Array.isArray(companionResult?.reasons) && companionResult.reasons.length) {
      setReasons((previous) => [...new Set([...previous, ...companionResult.reasons.map((reason) => `AI: ${reason}`)])]);
    }
    const currentGuardRisk = strongerRisk(sessionGuardRisk.current, classifyFlags(combinedFlags));
    const merged = strongerRisk(baseFinalRisk, mergeRisk(currentGuardRisk, modelRisk));
    setFinalRisk(merged);
    setSessionMessages((old) => [...old, { role: 'assistant', content: companionResult.reply }].slice(-12));
    setVoiceStage('response');

    // If the user explicitly stated money was already transferred, immediately elevate 1930 and bank guidance.
    if (inspected.moneyTransferred) {
      setMoneyTransferred(true);
      sessionGuardRisk.current = 'high';
      setGuardRisk('high');
      setFinalRisk('high');
      const emergencyReply = mode === 'llm' && companionResult.reply
        ? companionResult.reply
        : `பயப்படாதீங்க, உங்க மேல எந்தத் தப்பும் இல்ல. ${rules.advice.moneyTransferred}`;
      setConsentState('pending');
      const consentQuestion = getTamilQuestion('familyConsent', profile.contactName);
      activeQuestionRef.current = consentQuestion;
      setPrompt(consentQuestion);
      setPhase('consent');
      setNotice('Financial emergency: call 1930 and notify your bank immediately.');
      await speak(emergencyReply, 'money-emergency');
      setBusy(false);
      return;
    }

    if (merged !== 'none') {
      const contextualAck = mode === 'llm' && companionResult.reply
        ? companionResult.reply
        : 'Bayapadureenga pola irukku. Naan unga kooda irukken. Konjam details ketkaren.';
      await startSafetyConversation(merged, companionResult.next_question, contextualAck, combinedFlags);
      setBusy(false);
      return;
    }

    if (dailyIndex === 2 && mode === 'scripted' && parseYesNo(trimmed) === 'yes') {
      await startSafetyConversation('possible', companionResult.next_question, 'Puriyudhu. Yaaravadhu apdi kettirundhaa, konjam details ketkaren.', combinedFlags);
      setBusy(false);
      return;
    }

    await speak(companionResult.reply);

    if (mode === 'llm') {
      const followQuestion = companionResult.next_question
        || (dailyIndex < 2 ? rules.companion.dailyQuestions[dailyIndex + 1] : 'Innum konjam pesalaamaa? Unga manasula irukkuradha sollunga.');
      if (dailyIndex < 2) setDailyIndex((idx) => idx + 1);
      activeQuestionRef.current = followQuestion;
      setPrompt(followQuestion);
      setPhase('chat');
      setBusy(false);
      return;
    }

    if (dailyIndex < 2) {
      const nextIndex = dailyIndex + 1;
      setDailyIndex(nextIndex);
      const nextQuestion = companionResult.next_question || rules.companion.dailyQuestions[nextIndex];
      activeQuestionRef.current = nextQuestion;
      setPrompt(nextQuestion);
      setPhase('chat');
    } else {
      activeQuestionRef.current = 'Nandri. Edhavadhu sandhegam irundha Thunai-kitta pesunga.';
      setPrompt(activeQuestionRef.current);
      setPhase('home');
    }
    setBusy(false);
  };

  // Run one of the three simulated practice scenarios through the real pipeline.
  const runDemoScenario = async (scenario) => {
    if (busy) return;
    setTranscriptProvider('demo');
    setTranscriptConfidence(1);
    setNotice(`Simulated practice scenario (${scenario.badge}): processed through the live Safety Guard and companion pipeline.`);
    await handleConfirmedUtterance(scenario.utterance, { freshSession: true });
  };

  // Safety mode asks no more than two relevant follow-up questions.
  const startSafetyConversation = async (risk, preferredQuestion, acknowledgement, knownFlags = flags) => {
    setFinalRisk((old) => strongerRisk(old, risk));
    setPhase('safety');
    const queue = buildFollowUpQueue(knownFlags, preferredQuestion);
    setFollowUps(queue);
    setFollowUpIndex(0);
    if (queue.length > 0) {
      activeQuestionRef.current = queue[0].text;
      setPrompt(queue[0].text);
      setPhase('followup');
      await speak(acknowledgement || 'Bayapadureenga pola irukku. Naan unga kooda irukken. Konjam details ketkaren.');
    } else {
      await finishSafety(risk);
    }
  };

  // Answers update the exact signal category associated with the current question.
  const processFollowUpAnswer = async (answer) => {
    const current = followUps[followUpIndex];
    if (!current) return;
    const nextFlags = { ...flags, [current.id]: answer === 'yes' };
    setFlags(nextFlags);
    const guardResult = classifyFlags(nextFlags);
    sessionGuardRisk.current = strongerRisk(sessionGuardRisk.current, guardResult);
    setGuardRisk(sessionGuardRisk.current);
    const mergedSoFar = strongerRisk(finalRisk, mergeRisk(sessionGuardRisk.current, llmRisk));
    setFinalRisk(mergedSoFar);
    const nextIndex = followUpIndex + 1;
    if (nextIndex < followUps.length) {
      setFollowUpIndex(nextIndex);
      activeQuestionRef.current = followUps[nextIndex].text;
      setPrompt(followUps[nextIndex].text);
      setPhase('followup');
      await speechOutput.speak(followUps[nextIndex].text);
      return;
    }
    await finishSafety(mergedSoFar);
  };

  // Present fixed, reviewed safety language before any phone or messaging action.
  const finishSafety = async (risk) => {
    const advice = rules.advice[risk] || rules.advice.possible;
    const clip = risk === 'high' ? 'high-advice' : risk === 'possible' ? 'possible-advice' : 'none-advice';
    setReply(advice);
    activeQuestionRef.current = rules.questions.moneyTransferred;
    setPrompt(rules.questions.moneyTransferred);
    setPhase('moneyCheck');
    await speak(advice, clip);
  };

  // A reported transfer upgrades the session to high risk and prioritises 1930.
  const answerMoneyQuestion = async (answer) => {
    setMoneyTransferred(answer === 'yes');
    if (answer === 'yes') {
      setFlags((old) => ({ ...old, money: true }));
      sessionGuardRisk.current = 'high';
      setGuardRisk('high');
      setFinalRisk('high');
      await speak(rules.advice.moneyTransferred, 'money-emergency');
      setNotice('Financial emergency: call 1930 and notify your bank immediately.');
    }
    if (answer === 'yes' || finalRisk === 'high') {
      setConsentState('pending');
      const question = getTamilQuestion('familyConsent', profile.contactName);
      activeQuestionRef.current = question;
      setPrompt(question);
      setPhase('consent');
      if (answer !== 'yes') {
        await speechOutput.speak(question);
      }
    } else {
      setPhase('result');
    }
  };

  // Only this explicit user action may open a prefilled WhatsApp/SMS composer.
  const answerConsent = (choice) => {
    if (choice === 'no') {
      setConsentState('declined');
      setPhase('result');
      setNotice('Family notification skipped. No message was opened.');
      return;
    }
    setConsentState('confirmed');
    const details = { phone: profile.whatsapp, parentName: profile.parentName, consent: true };
    const url = choice === 'sms' ? buildSmsUrl(details) : buildWhatsAppUrl(details);
    if (!url) {
      setNotice('Trusted contact details are missing. Please update family setup.');
      setPhase('result');
      return;
    }
    // Opening the composer does not send. The senior must press Send themselves.
    window.location.assign(url);
  };

  const confirmTranscript = async () => {
    if (confirmKind === 'accepted-yesno') {
      const answer = pendingSpokenAnswer;
      const purpose = listeningPurpose;
      setPendingSpokenAnswer(null);
      setConfirmKind('transcript');
      if (purpose === 'followup') return processFollowUpAnswer(answer);
      if (purpose === 'moneyCheck') return answerMoneyQuestion(answer);
      if (purpose === 'consent') {
        if (answer === 'no') {
          setConsentState('declined');
          setPhase('result');
          setNotice('Family notification skipped. No message was opened.');
        } else {
          setConsentState('confirmed');
          setPhase('consent-channel');
          setPrompt('WhatsApp-la anuppanuma, illa SMS-la anuppanuma?');
          await speechOutput.speak('WhatsApp-la anuppanuma, illa SMS-la anuppanuma?');
        }
        return undefined;
      }
    }
    if (confirmKind === 'yesno') {
      updateGuardFromText(transcript);
      const parsed = parseYesNo(transcript);
      if (!parsed) {
        setNotice('Aam-aa, Illai-yaa? Please use the large buttons.');
        setConfirmKind('transcript');
        setPrompt(activeQuestionRef.current);
        setPhase(listeningPurpose);
        return undefined;
      }
      setPendingSpokenAnswer(parsed);
      setConfirmKind('accepted-yesno');
      setPrompt(`Neenga '${parsed === 'yes' ? 'aam' : 'illa'}'-nu sonneenga, sariya?`);
      setPhase('confirm-yesno');
      await speechOutput.speak(`Neenga '${parsed === 'yes' ? 'aam' : 'illa'}'-nu sonneenga, sariya?`);
      return undefined;
    }
    return handleConfirmedUtterance(transcript);
  };

  const handleYesNoTap = async (answer) => {
    if (phase === 'confirm-yesno') {
      setPendingSpokenAnswer(null);
      setConfirmKind('transcript');
      if (listeningPurpose === 'followup') return processFollowUpAnswer(answer);
      if (listeningPurpose === 'moneyCheck') return answerMoneyQuestion(answer);
      if (listeningPurpose === 'consent') {
        if (answer === 'no') {
          setConsentState('declined');
          setPhase('result');
          return setNotice('Family notification skipped.');
        }
        setConsentState('confirmed');
        setPhase('consent-channel');
        return setPrompt('WhatsApp-la anuppanuma, illa SMS-la anuppanuma?');
      }
    }
    if (phase === 'moneyCheck') return answerMoneyQuestion(answer);
    if (phase === 'consent') return answerConsent(answer === 'yes' ? 'whatsapp' : 'no');
    if (phase === 'followup') return processFollowUpAnswer(answer);
    if (phase === 'chat') {
      const synthetic = answer === 'yes' ? 'Aam' : 'Illa';
      return handleConfirmedUtterance(synthetic);
    }
    return undefined;
  };

  const repeatTranscript = () => {
    setTranscript('');
    setVoiceStage('ready');
    setPhase(confirmKind === 'yesno' || confirmKind === 'accepted-yesno' ? listeningPurpose : 'chat');
    setConfirmKind('transcript');
    setPendingSpokenAnswer(null);
    setPrompt(activeQuestionRef.current);
    setNotice('Please press the microphone and repeat slowly, or type below.');
  };

  const handleFallbackText = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const text = String(form.get('fallbackText') || '').trim();
    if (!text) return;
    formElement.reset();
    const targetPhase = phase === 'home' ? 'chat' : phase;
    setTranscript(text);
    setTranscriptConfidence(1);
    setTranscriptProvider('text');
    setVoiceStage('received');
    setListeningPurpose(targetPhase);
    setConfirmKind(['followup', 'moneyCheck', 'consent'].includes(targetPhase) ? 'yesno' : 'transcript');
    setPhase('confirm');
    setNotice('Text input received: review before Thunai processes this message.');
  };

  const startButtonAction = () => {
    if (phase === 'listening') {
      speechInput.stop();
      return undefined;
    }
    if (phase === 'home') return startDailySession();
    if (phase === 'confirm' || phase === 'confirm-yesno') return confirmTranscript();
    if (phase === 'consent-channel') return undefined;
    return beginListening();
  };

  const statusDescriptor = useMemo(() => {
    if (phase === 'listening' && voiceStage === 'processing') {
      return { key: 'processing', text: 'Processing voice · குரலை எழுத்தாக மாற்றுகிறது…' };
    }
    if (phase === 'listening') {
      return {
        key: 'recording',
        text: canUseCloudVoice
          ? `Recording (${recordingSeconds}s / ${sttMaxSeconds}s) · பதிவு செய்கிறது`
          : 'Recording · கேட்டுக்கொண்டிருக்கிறது',
      };
    }
    if (busy || voiceStage === 'thinking') {
      return { key: 'thinking', text: 'Thunai is thinking · துணை யோசிக்கிறது…' };
    }
    if (phase === 'confirm' || phase === 'confirm-yesno') {
      return { key: 'received', text: 'Transcript received · நீங்கள் சொன்னது கிடைத்தது' };
    }
    if (tapOnly || voiceStage === 'unavailable') {
      return { key: 'unavailable', text: 'Voice unavailable · Text input available (தட்டச்சு வசதி தயார்)' };
    }
    if (voiceStage === 'response' && phase !== 'home') {
      return { key: 'response', text: showTextBox ? 'Response ready · Text input available' : 'Response ready · பதில் தயார்' };
    }
    return { key: 'ready', text: showTextBox ? 'Ready to listen · Text input available' : 'Ready to listen · பேசத் தயார்' };
  }, [phase, voiceStage, busy, canUseCloudVoice, recordingSeconds, sttMaxSeconds, tapOnly, showTextBox]);

  const matchedLabels = useMemo(() => reasons.map((id) => rules.signals[id]?.label || id), [reasons]);
  const callContact = buildCallUrl(profile.whatsapp);
  const moneyUrgent = moneyTransferred === true;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">த</div>
          <div>
            <strong>Thunai</strong>
            <span>Your Tamil AI companion</span>
          </div>
        </div>
        <button className="setup-link" type="button" onClick={() => setShowSetup(true)}>⚙ Family setup</button>
      </header>

      <section className="hero-card">
        <div className="hero-copy">
          <span className="eyebrow">EVERYDAY ACCESS</span>
          <h1>Vanakkam {profile.parentName || 'Amma'} <span aria-hidden="true">🌼</span></h1>
          <p>Unga kooda pesa naan irukken. Naan oru AI companion.</p>
        </div>

        <div className="mode-strip">
          <span className={`mode-dot ${mode === 'llm' ? 'dot-ai' : ''}`} />
          {mode === 'llm' ? 'AI companion mode' : 'Scripted companion mode'}
          <span className="mode-note">· {modeNotice}</span>
        </div>

        <div className="status-bar" role="status" aria-live="polite">
          <span className={`status-pill status-${statusDescriptor.key}`}>{statusDescriptor.text}</span>
        </div>

        <div className={`talk-orb ${phase === 'listening' ? 'is-listening' : ''}`}>
          <button
            className="talk-button"
            type="button"
            onClick={startButtonAction}
            disabled={(busy && phase !== 'listening') || phase === 'consent-channel'}
            aria-label={phase === 'listening' ? 'பதிவை நிறுத்தி அனுப்பு' : 'பேச தொடங்கு'}
          >
            <span className="mic-icon">{phase === 'listening' ? '⏹️' : '🎙️'}</span>
            <span>
              {phase === 'home'
                ? 'பேச தொடங்கு'
                : phase === 'listening'
                  ? (voiceStage === 'processing' ? 'செயலாக்குகிறது…' : 'நிறுத்தி அனுப்பு')
                  : phase === 'confirm' || phase === 'confirm-yesno'
                    ? 'சரிபார்க்கவும்'
                    : phase === 'consent-channel'
                      ? 'தேர்வு செய்யவும்'
                      : 'பேசுங்கள்'}
            </span>
            <small>
              {phase === 'home'
                ? 'Press and talk in Tamil or Tanglish'
                : phase === 'listening'
                  ? (voiceStage === 'processing' ? 'Converting speech to text…' : 'Tap here when finished speaking')
                  : phase === 'consent-channel'
                    ? 'Choose WhatsApp or SMS below'
                    : 'Tap to speak (up to 15s)'}
            </small>
          </button>
        </div>

        {sttConfigured && (
          <p className="voice-privacy-inline">
            {voiceConsent === 'granted' ? (
              <>
                🔊 Cloud voice active: short clips are sent to Sarvam AI (Saaras v4) only for transcription and never saved.{' '}
                <button type="button" className="inline-link-button" onClick={stopUsingCloudVoice}>
                  Stop using voice input
                </button>
              </>
            ) : voiceConsent === 'declined' ? (
              <>
                🔇 Cloud voice input is turned off.{' '}
                <button type="button" className="inline-link-button" onClick={() => setVoiceConsent('unset')}>
                  Re-enable Sarvam voice
                </button>
              </>
            ) : (
              <>🔒 Voice clips are sent to Sarvam AI&apos;s cloud for transcription only after your permission.</>
            )}
          </p>
        )}

        <div className="reply-card" aria-live="polite">
          <div className="reply-avatar">த</div>
          <div className="reply-body">
            <div className="reply-header-row">
              <span className="reply-label">
                THUNAI SAYS {ttsConfigured && voiceOutputEnabled ? '· BULBUL V4 VOICE' : ''}
              </span>
              {ttsState.loading && <span className="tts-status-tag">Generating Tamil voice…</span>}
              {ttsState.playing && <span className="tts-status-tag tts-playing-tag">🔊 Speaking…</span>}
            </div>
            <p>{reply}</p>
            <div className="audio-controls" role="group" aria-label="Voice response controls">
              {ttsState.autoplayBlocked && (
                <button
                  type="button"
                  className="audio-btn audio-btn-play"
                  onClick={() => speechOutput.replay()}
                >
                  ▶️ Play Tamil audio · குரலைக் கேள்
                </button>
              )}
              <button
                type="button"
                className="audio-btn"
                onClick={() => speechOutput.replay()}
                disabled={ttsState.loading}
              >
                🔊 Replay · மீண்டும் கேள்
              </button>
              {ttsState.playing && (
                <button
                  type="button"
                  className="audio-btn audio-btn-stop"
                  onClick={() => speechOutput.stop()}
                >
                  ⏹ Stop audio · நிறுத்து
                </button>
              )}
              <button
                type="button"
                className="audio-btn"
                onClick={toggleVoiceOutput}
                aria-pressed={voiceOutputEnabled}
              >
                {voiceOutputEnabled ? '🔔 Voice output: ON' : '🔕 Voice output: OFF'}
              </button>
            </div>
          </div>
        </div>

        {notice && <div className="notice" role="status">{notice}</div>}

        <div className="hero-actions">
          {phase === 'home' && (
            <button className="button button-secondary wide-button" type="button" onClick={startDailySession}>
              Start daily check-in
            </button>
          )}
          <button
            className="button button-secondary wide-button"
            type="button"
            onClick={() => {
              if (phase === 'home') setPhase('chat');
              setShowTextBox((v) => !v);
            }}
          >
            {showTextBox || tapOnly ? '⌨️ Text input available below' : '⌨️ Type in Tamil / Tanglish instead'}
          </button>
        </div>
      </section>

      {(phase === 'chat' || phase === 'listening' || phase === 'confirm' || phase === 'confirm-yesno' || phase === 'followup' || phase === 'moneyCheck' || phase === 'consent' || phase === 'consent-channel') && (
        <section className="interaction-card">
          <div className="section-heading">
            <span className="eyebrow">YOUR CONVERSATION</span>
            {busy && phase !== 'listening' && <span className="thinking"><i /> Thunai is thinking</span>}
            {phase === 'chat' && (
              <button type="button" className="text-button compact-button" onClick={() => setPhase('home')}>
                முகப்பு · Home
              </button>
            )}
          </div>

          {phase === 'listening' && (
            <div className="listening-state">
              <div className="pulse-ring"><span>{voiceStage === 'processing' ? '⏳' : '🎙️'}</span></div>
              <strong>
                {voiceStage === 'processing'
                  ? 'Processing voice…'
                  : `Thunai is recording${canUseCloudVoice ? ` (${recordingSeconds}s / ${sttMaxSeconds}s)` : ''}`}
              </strong>
              <p>
                {voiceStage === 'processing'
                  ? 'Konjam porunga, unga kuralai ezhuthaaga maatrugiren.'
                  : 'Pesunga. Mudichadhum Stop அழுத்தவும்; வேண்டாம் என்றால் Cancel அழுத்தவும்.'}
              </p>
              <div className="button-row listening-controls">
                {voiceStage !== 'processing' && (
                  <button type="button" className="button button-primary" onClick={() => speechInput.stop()}>
                    ⏹ பேசி முடித்தேன் · Stop &amp; send
                  </button>
                )}
                <button type="button" className="button button-secondary" onClick={() => speechInput.cancel()}>
                  ✕ ரத்து செய் · Cancel
                </button>
              </div>
            </div>
          )}

          {(phase === 'confirm' || phase === 'confirm-yesno') && (
            <div className="transcript-box">
              <span className="eyebrow">
                {transcriptProvider === 'sarvam'
                  ? 'SAARAS V4 TRANSCRIPT RECEIVED'
                  : transcriptProvider === 'demo'
                    ? 'SIMULATED PRACTICE INPUT'
                    : transcriptProvider === 'text'
                      ? 'TYPED TEXT · 100% CONFIDENCE'
                      : `HEARD TEXT · ${Math.round(transcriptConfidence * 100)}% CONFIDENCE`}
              </span>
              <p>{transcript}</p>
              <strong>{phase === 'confirm-yesno' ? prompt : 'Sariya? (சரியா?)'}</strong>
              <div className="button-row">
                <button className="button button-primary" type="button" onClick={confirmTranscript}>ஆம், சரி</button>
                <button className="button button-secondary" type="button" onClick={repeatTranscript}>மீண்டும் சொல்லவும்</button>
              </div>
            </div>
          )}

          {phase === 'followup' && (
            <div className="question-panel">
              <p className="question-text">{prompt}</p>
              <div className="button-row">
                <button className="button button-yes" type="button" onClick={() => handleYesNoTap('yes')}>ஆம்</button>
                <button className="button button-no" type="button" onClick={() => handleYesNoTap('no')}>இல்லை</button>
              </div>
              <button className="text-button" type="button" onClick={beginListening}>🎙️ Voice answer</button>
            </div>
          )}

          {phase === 'moneyCheck' && (
            <div className="question-panel">
              <p className="question-text">{rules.questions.moneyTransferred}</p>
              <div className="button-row">
                <button className="button button-yes" type="button" onClick={() => answerMoneyQuestion('yes')}>ஆம்</button>
                <button className="button button-no" type="button" onClick={() => answerMoneyQuestion('no')}>இல்லை</button>
              </div>
            </div>
          )}

          {phase === 'consent' && (
            <div className="question-panel">
              <p className="question-text">{getTamilQuestion('familyConsent', profile.contactName)}</p>
              <p className="muted">Message opens only after your confirmation. You will review and press Send yourself.</p>
              <div className="button-row">
                <button className="button button-yes" type="button" onClick={() => answerConsent('whatsapp')}>ஆம் – WhatsApp</button>
                <button className="button button-no" type="button" onClick={() => answerConsent('no')}>இல்லை</button>
              </div>
              <button className="text-button" type="button" onClick={() => answerConsent('sms')}>ஆம் – Use SMS instead</button>
            </div>
          )}

          {phase === 'consent-channel' && (
            <div className="question-panel">
              <p className="question-text">Message anuppa channel select pannunga.</p>
              <p className="muted">You already confirmed. Nothing is sent automatically.</p>
              <div className="button-row">
                <button className="button button-primary" type="button" onClick={() => answerConsent('whatsapp')}>Open WhatsApp</button>
                <button className="button button-secondary" type="button" onClick={() => answerConsent('sms')}>Open SMS</button>
              </div>
              <button className="text-button" type="button" onClick={() => answerConsent('no')}>Cancel</button>
            </div>
          )}

          {phase === 'chat' && (
            <div className="question-panel">
              <p className="question-text">{prompt}</p>
              <p className="muted">Press the large microphone button to speak in Tamil or Tanglish, or type below.</p>
              {(tapOnly || showTextBox) && dailyIndex === 2 && mode === 'scripted' && (
                <div className="button-row">
                  <button className="button button-yes" type="button" onClick={() => handleYesNoTap('yes')}>ஆம்</button>
                  <button className="button button-no" type="button" onClick={() => handleYesNoTap('no')}>இல்லை</button>
                </div>
              )}
            </div>
          )}

          {(tapOnly || showTextBox) && phase !== 'listening' && (
            <form className="fallback-form" onSubmit={handleFallbackText}>
              <label htmlFor="fallbackText">Type a reply in Tamil, Tanglish, or English</label>
              <div className="fallback-row">
                <input id="fallbackText" name="fallbackText" placeholder="உதாரணம்: Innaiku romba tired-ah irukken" />
                <button className="button button-primary" type="submit">Send</button>
              </div>
            </form>
          )}
        </section>
      )}

      {(phase === 'safety' || phase === 'followup' || phase === 'result' || phase === 'moneyCheck' || phase === 'consent' || phase === 'consent-channel') && finalRisk !== 'none' && (
        <section className={`safety-card risk-border-${finalRisk}`}>
          <div className="safety-heading">
            <div>
              <span className="eyebrow">SAFETY CHECK</span>
              <h2>Thunai found warning signs</h2>
            </div>
            <RiskBadge risk={finalRisk} />
          </div>
          <p className="safety-copy">{rules.advice[finalRisk]}</p>
          {matchedLabels.length > 0 && (
            <div className="sign-list">
              <strong>Signals noticed</strong>
              {matchedLabels.map((label) => <span key={label}>• {label}</span>)}
            </div>
          )}
          {moneyUrgent && (
            <div className="urgent-banner">
              <strong>Money may have been transferred.</strong>
              <span>Call 1930 and notify your bank immediately.</span>
            </div>
          )}
          <div className="action-stack">
            {moneyUrgent && <a className="button button-danger" href={build1930Url()}>Call 1930 first</a>}
            {callContact && <a className="button button-primary" href={callContact}>Call {profile.contactName || 'trusted contact'}</a>}
            {!moneyUrgent && <a className="button button-danger-outline" href={build1930Url()}>Call 1930</a>}
            {phase === 'result' && finalRisk === 'high' && consentState === 'declined' && <p className="muted">No family message was opened.</p>}
            {phase === 'result' && (
              <button type="button" className="button button-secondary" onClick={startDailySession}>
                Start new conversation
              </button>
            )}
          </div>
        </section>
      )}

      <section className="demo-card" aria-label="Try Thunai simulated demo scenarios">
        <div className="section-heading">
          <span className="eyebrow">TRY THUNAI · SIMULATED PRACTICE SCENARIOS</span>
          <span className="demo-tag">Simulated examples</span>
        </div>
        <p className="muted demo-disclaimer">
          For judges &amp; families: tap a practice scenario below to send the sample utterance through Thunai&apos;s live
          Normalizer → Independent Safety Guard → Companion → Monotonic Risk Merge → Tamil Voice Output pipeline. These are
          simulated text inputs (not a live microphone capture, real scam call, money transfer, or automatic family alert).
        </p>
        <div className="demo-grid">
          {DEMO_SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className="demo-scenario-btn"
              disabled={busy}
              onClick={() => runDemoScenario(scenario)}
            >
              <span className="demo-badge">{scenario.badge}</span>
              <strong className="demo-utterance">&ldquo;{scenario.utterance}&rdquo;</strong>
              <span className="demo-desc">{scenario.description}</span>
            </button>
          ))}
        </div>
      </section>

      <footer className="privacy-footer">
        <span>🔒 Thunai never saves your voice clips or conversation history on this device or server.</span>
        <span>When cloud voice is enabled with your consent, short audio is sent to Sarvam AI (Saaras v4) for transcription.</span>
        <span>Thunai is an AI companion — never a replacement for family, your bank, or emergency services (1930).</span>
      </footer>

      {showDebug && (
        <aside className="debug-panel">
          <div className="debug-head">
            <strong>Developer diagnostics</strong>
            <button type="button" onClick={() => setShowDebug(false)}>×</button>
          </div>
          <pre>
            {JSON.stringify(
              {
                transcript,
                transcriptProvider,
                matchedSigns: reasons,
                flags,
                guardRisk,
                llmRisk,
                finalRisk,
                mode,
                sttConfigured,
                ttsConfigured,
                ttsSpeaker,
                voiceConsent,
                voiceOutputEnabled,
                phase,
                moneyTransferred,
                consentState,
              },
              null,
              2,
            )}
          </pre>
        </aside>
      )}

      {showVoiceConsentModal && (
        <VoicePrivacyModal
          maxSeconds={sttMaxSeconds}
          onAccept={acceptVoiceConsent}
          onDecline={declineVoiceConsent}
        />
      )}

      {showSetup && (
        <SetupModal
          profile={profile}
          onClose={() => setShowSetup(false)}
          onSave={(value) => {
            const saved = saveProfile(value);
            setProfile(saved);
            setShowSetup(false);
            setNotice('Family details saved on this device.');
          }}
        />
      )}
    </main>
  );
}

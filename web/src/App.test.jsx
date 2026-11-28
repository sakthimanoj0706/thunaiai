import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from './App.jsx';

describe('main screen no-key startup and judge demo mode', () => {
  it('renders the main screen, scripted-mode notice, audio controls and three simulated demo scenarios without environment variables', () => {
    const html = renderToString(<App />);
    expect(html).toContain('பேச தொடங்கு');
    expect(html).toContain('AI companion key not set');
    expect(html).toContain('Scripted companion mode');
    expect(html).toContain('Replay · மீண்டும் கேள்');
    expect(html).toContain('TRY THUNAI · SIMULATED PRACTICE SCENARIOS');
    expect(html).toContain('Innaiku romba tired-ah irukken.');
    expect(html).toContain('Oru person phone panni police-nu solli OTP kettaaru.');
    expect(html).toContain('Avanga sonnadha nambi naan already panam transfer panniten.');
  });
});

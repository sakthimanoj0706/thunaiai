import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from './App.jsx';

describe('main screen no-key startup', () => {
  it('renders the main screen and scripted-mode notice without environment variables', () => {
    const html = renderToString(<App />);
    expect(html).toContain('பேச தொடங்கு');
    expect(html).toContain('AI companion key not set');
    expect(html).toContain('Scripted companion mode');
  });
});

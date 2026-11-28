import { describe, expect, it } from 'vitest';
import { mergeRisk } from './safetyGuard.js';

describe('risk merging', () => {
  it('does not let LLM none downgrade guard high', () => {
    expect(mergeRisk('high', 'none')).toBe('high');
  });
  it('keeps possible if guard is possible and LLM says none', () => {
    expect(mergeRisk('possible', 'none')).toBe('possible');
  });
  it('allows LLM to raise risk', () => {
    expect(mergeRisk('none', 'high')).toBe('high');
  });
  it('defaults malformed risk to possible', () => {
    expect(mergeRisk('none', 'unknown')).toBe('possible');
  });
});

import { describe, expect, it } from 'vitest';
import { parseYesNo } from './answers.js';

describe('Tamil/Tanglish yes/no parsing', () => {
  it('parses clear Tamil and Tanglish yes/no answers', () => {
    expect(parseYesNo('Aam')).toBe('yes');
    expect(parseYesNo('ஆம்')).toBe('yes');
    expect(parseYesNo('Illa')).toBe('no');
    expect(parseYesNo('இல்லை')).toBe('no');
  });

  it('returns null for contradictory or uncertain answers', () => {
    expect(parseYesNo('Aam illa')).toBeNull();
    expect(parseYesNo('Hello, yaaru pesuringa')).toBeNull();
    expect(parseYesNo('')).toBeNull();
  });
});

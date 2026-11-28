import { describe, expect, it } from 'vitest';
import { classifyFlags, inspectUtterance } from './safetyGuard.js';

describe('Thunai independent Safety Guard', () => {
  it('flags authority plus arrest as high', () => {
    const result = inspectUtterance('Police-nu solraanga, arrest pannuvom-nu');
    expect(result.risk).toBe('high');
    expect(result.matches).toEqual(expect.arrayContaining(['authority', 'arrest']));
  });

  it('flags police impersonation plus OTP demand in Tanglish as high', () => {
    const result = inspectUtterance('Oru person phone panni police-nu solli OTP kettaaru.');
    expect(result.risk).toBe('high');
    expect(result.matches).toEqual(expect.arrayContaining(['authority', 'money']));
  });

  it('flags an OTP demand or digital arrest threat as high', () => {
    expect(inspectUtterance('OTP kekkaraanga').risk).toBe('high');
    expect(inspectUtterance('Digital arrest-nu solraanga').risk).toBe('high');
  });

  it('flags a bank/KYC mention as possible, not high', () => {
    const result = inspectUtterance('Bank-la irundhu call, KYC update');
    expect(result.risk).toBe('possible');
    expect(result.matches).toEqual(['authority']);
  });

  it('does not trigger warnings on ordinary greetings or harmless mentions of police, banks, OTP advice, or news', () => {
    expect(inspectUtterance('Hello, yaaru pesuringa').risk).toBe('none');
    expect(inspectUtterance('Innaiku romba tired-ah irukken.').risk).toBe('none');
    expect(inspectUtterance('En paiyan police officer-ah vela seiraan').risk).toBe('none');
    expect(inspectUtterance('Naan inniku bank-ku poi passbook update pannen').risk).toBe('none');
    expect(inspectUtterance('En ponnu sonnaa OTP yaarukkum solla koodadhu').risk).toBe('none');
    expect(inspectUtterance('TV news-la digital arrest pathi paathen').risk).toBe('none');
  });

  it('flags secrecy instructions on suspicious calls as high', () => {
    expect(inspectUtterance('Yaarukkum solla koodadhu').risk).toBe('high');
    expect(inspectUtterance('Family-kitta solla koodadhu-nu sonnaanga').risk).toBe('high');
  });

  it('covers all five warning categories including CBI, court, customs and video pressure', () => {
    expect(inspectUtterance('CBI officer-nu sonnaanga').matches).toContain('authority');
    expect(inspectUtterance('Court-nu solraanga').matches).toContain('authority');
    expect(inspectUtterance('Customs officer-nu sonnaanga').matches).toContain('authority');
    expect(inspectUtterance('Video call cut panna koodadhu').risk).toBe('possible');
    expect(inspectUtterance('Bank-la irundhu call, video call-la irunga').risk).toBe('high');
  });

  it('handles Tamil script warning phrases and already-transferred money (including Scenario C)', () => {
    expect(inspectUtterance('போலீஸ் என்று சொன்னார்கள், கைது செய்வோம்').risk).toBe('high');
    const tamilSent = inspectUtterance('பணம் அனுப்பிவிட்டேன்');
    expect(tamilSent.risk).toBe('high');
    expect(tamilSent.moneyTransferred).toBe(true);
    const scenarioC = inspectUtterance('Avanga sonnadha nambi naan already panam transfer panniten.');
    expect(scenarioC.risk).toBe('high');
    expect(scenarioC.moneyTransferred).toBe(true);
  });

  it('respects explicit negation while still catching later unnegated threats', () => {
    expect(inspectUtterance('They did not ask for money transfer').risk).toBe('none');
    expect(inspectUtterance('Arrest pannuvom illai').risk).toBe('none');
    expect(inspectUtterance('கைது செய்வோம் இல்லை').risk).toBe('none');
    expect(inspectUtterance('They did not ask for money transfer, aana OTP kekkaraanga').risk).toBe('high');
    expect(inspectUtterance('OTP kekkaraanga, aana naan solla maatten').risk).toBe('high');
  });

  it('treats empty or blank transcripts as uncertain possible risk', () => {
    const result = inspectUtterance('   ');
    expect(result.uncertain).toBe(true);
    expect(result.risk).toBe('possible');
  });

  it('classifies combined possible signals as high and single possible signal as possible', () => {
    expect(classifyFlags({ authority: true, video: true })).toBe('high');
    expect(classifyFlags({ authority: true, arrest: false, money: false })).toBe('possible');
    expect(classifyFlags({ authority: false, arrest: false, secrecy: false, money: false, video: false })).toBe('none');
  });
});

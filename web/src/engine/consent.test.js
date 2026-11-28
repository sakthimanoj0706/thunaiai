import { describe, expect, it } from 'vitest';
import { build1930Url, buildCallUrl, buildSmsUrl, buildWhatsAppUrl } from '../services/actions.js';
import { isValidPhone } from '../services/storage.js';

describe('notification consent and emergency actions', () => {
  it('never creates a WhatsApp link without explicit consent', () => {
    expect(buildWhatsAppUrl({ phone: '+919876543210', parentName: 'Amma' })).toBeNull();
    expect(buildWhatsAppUrl({ phone: '+919876543210', parentName: 'Amma', consent: false })).toBeNull();
  });

  it('creates a prefilled WhatsApp link only after consent and valid phone', () => {
    const url = buildWhatsAppUrl({ phone: '+919876543210', parentName: 'Amma', consent: true });
    expect(url).toContain('https://wa.me/919876543210?text=');
    expect(decodeURIComponent(url)).toContain('Amma');
    expect(buildWhatsAppUrl({ phone: '', parentName: 'Amma', consent: true })).toBeNull();
  });

  it('creates an SMS link only after consent', () => {
    expect(buildSmsUrl({ phone: '+919876543210', parentName: 'Amma', consent: false })).toBeNull();
    expect(buildSmsUrl({ phone: '+919876543210', parentName: 'Amma', consent: true })).toContain('sms:+919876543210');
  });

  it('creates tel links for trusted contact and emergency 1930 helpline', () => {
    expect(buildCallUrl('+91 98765 43210')).toBe('tel:+919876543210');
    expect(buildCallUrl('')).toBeNull();
    expect(build1930Url()).toBe('tel:1930');
  });

  it('validates international WhatsApp phone numbers', () => {
    expect(isValidPhone('+919876543210')).toBe(true);
    expect(isValidPhone('123')).toBe(false);
    expect(isValidPhone('abc')).toBe(false);
  });
});

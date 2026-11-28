import { phoneDigits } from './storage.js';

/**
 * Notification URLs are only produced after an explicit fresh confirmation.
 * Opening WhatsApp never sends a message; the senior must press Send there.
 */
export function buildWhatsAppUrl({ phone, parentName, consent = false }) {
  if (consent !== true || !phoneDigits(phone)) return null;
  const message = `Thunai detected warning signs of a possible digital-arrest scam involving ${parentName || 'your family member'}. Please call them immediately and check they are safe.`;
  return `https://wa.me/${phoneDigits(phone)}?text=${encodeURIComponent(message)}`;
}

export function buildSmsUrl({ phone, parentName, consent = false }) {
  if (consent !== true || !phoneDigits(phone)) return null;
  const message = `Thunai detected warning signs of a possible digital-arrest scam involving ${parentName || 'your family member'}. Please call them immediately and check they are safe.`;
  return `sms:+${phoneDigits(phone)}?body=${encodeURIComponent(message)}`;
}

export function buildCallUrl(phone) {
  const digits = phoneDigits(phone);
  return digits ? `tel:+${digits}` : null;
}

export function build1930Url() {
  return 'tel:1930';
}

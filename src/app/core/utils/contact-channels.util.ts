/** Normalize phone for `tel:` links and schema.org (prefer E.164). */
export function telHrefFromPhone(phone: string): string {
  const t = phone.trim();
  if (!t) return '';
  const cleaned = t.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return `tel:${cleaned}`;
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 10) return `tel:+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `tel:+${digits}`;
  return `tel:${digits}`;
}

/** Display / schema telephone — E.164 when possible. */
export function normalizeTelephoneDisplay(phone: string): string {
  const href = telHrefFromPhone(phone);
  if (!href) return phone.trim();
  return href.replace(/^tel:/, '');
}

/** WhatsApp link: accepts wa.me URL, https URL, or bare mobile number. */
export function normalizeWhatsappHref(raw: string): string {
  const t = raw.trim();
  if (!t) return '';
  if (/^https?:\/\//i.test(t)) return t;
  if (/^wa\.me\//i.test(t)) return `https://${t}`;
  const digits = t.replace(/\D/g, '');
  if (!digits) return '';
  return `https://wa.me/${digits}`;
}

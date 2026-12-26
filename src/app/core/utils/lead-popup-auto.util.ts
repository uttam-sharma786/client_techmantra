import { LEAD_POPUP_CONFIG } from '../constants';

export function markLeadPopupSessionSeen(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(LEAD_POPUP_CONFIG.SESSION_STORAGE_KEY, '1');
  } catch {
    /* quota / private mode */
  }
}

export function hasLeadPopupSessionSeen(): boolean {
  if (typeof sessionStorage === 'undefined') return false;
  try {
    return sessionStorage.getItem(LEAD_POPUP_CONFIG.SESSION_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Returns a cancel function (clear timeout). Caller should invoke on destroy and before manual open. */
export function scheduleAutoLeadPopup(opts: {
  isBrowser: boolean;
  delayMs: number;
  shouldSkip: () => boolean;
  onFire: () => void;
}): () => void {
  if (!opts.isBrowser || typeof window === 'undefined') return () => {};
  if (opts.shouldSkip()) return () => {};
  const id = window.setTimeout(() => {
    if (opts.shouldSkip()) return;
    opts.onFire();
  }, opts.delayMs);
  return () => clearTimeout(id);
}

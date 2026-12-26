import { Injectable, signal, effect, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'tm-theme';

/**
 * Centralized theme service.
 * Default theme is `light` (first visit), persisted in localStorage,
 * applies/removes the `dark` class on the document root.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  readonly theme = signal<ThemeMode>(this.readInitial());

  constructor() {
    effect(() => {
      const mode = this.theme();
      if (!this.isBrowser) return;
      const root = document.documentElement;
      if (mode === 'dark') root.classList.add('dark');
      else root.classList.remove('dark');
      try {
        localStorage.setItem(STORAGE_KEY, mode);
      } catch {
        /* ignore storage errors (private mode, etc.) */
      }
    });
  }

  toggle(): void {
    this.theme.update((m) => (m === 'dark' ? 'light' : 'dark'));
  }

  setTheme(mode: ThemeMode): void {
    this.theme.set(mode);
  }

  private readInitial(): ThemeMode {
    if (!this.isBrowser) return 'light';
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
      if (stored === 'dark' || stored === 'light') return stored;
    } catch {
      /* ignore */
    }
    return 'light';
  }
}

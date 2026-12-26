import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser, DOCUMENT } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { environment } from '../../../environments/environment';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Google Analytics 4 via gtag.js.
 * Loads the official snippet once, disables auto page_view (SPA), tracks router navigations.
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private initialized = false;

  init(): void {
    if (!this.isBrowser || this.initialized) return;
    this.initialized = true;

    // Defer third-party script bootstrap until the page is idle/first-loaded —
    // keeps ~800 KiB of GTM/gtag off the critical path and out of the initial
    // main-thread budget without changing what gets tracked.
    this.scheduleAfterLoad(() => {
      const gtmId = (environment as { googleTagManager?: { containerId?: string } })
        .googleTagManager?.containerId?.trim();
      if (gtmId) this.bootstrapGtm(gtmId);

      const measurementId = (environment as { googleAnalytics?: { measurementId?: string } })
        .googleAnalytics?.measurementId?.trim();
      if (!measurementId) return;

      this.bootstrapGtag(measurementId);
      this.trackRouteChanges(measurementId);
      this.trackPageView(measurementId, this.router.url);
    });
  }

  /** Run `fn` after window.load, then during an idle slot (with a timeout fallback). */
  private scheduleAfterLoad(fn: () => void): void {
    const win = this.document.defaultView;
    if (!win) return;
    const start = () => {
      const ric = (win as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
        .requestIdleCallback;
      if (typeof ric === 'function') {
        ric.call(win, fn, { timeout: 2000 });
      } else {
        setTimeout(fn, 0);
      }
    };
    if (this.document.readyState === 'complete') start();
    else win.addEventListener('load', start, { once: true });
  }

  /** Standard GTM bootstrap — dataLayer push + async gtm.js script. */
  private bootstrapGtm(containerId: string): void {
    const win = this.document.defaultView;
    if (!win) return;

    win.dataLayer = win.dataLayer || [];
    win.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });

    const loader = this.document.createElement('script');
    loader.async = true;
    loader.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(containerId)}`;
    this.document.head.appendChild(loader);
  }

  private bootstrapGtag(measurementId: string): void {
    const win = this.document.defaultView;
    if (!win) return;

    win.dataLayer = win.dataLayer || [];
    if (!win.gtag) {
      win.gtag = function gtag(...args: unknown[]) {
        win.dataLayer?.push(args);
      };
    }

    const loader = this.document.createElement('script');
    loader.async = true;
    loader.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    this.document.head.appendChild(loader);

    win.gtag('js', new Date());
    win.gtag('config', measurementId, { send_page_view: false });
  }

  private trackRouteChanges(measurementId: string): void {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.trackPageView(measurementId, event.urlAfterRedirects));
  }

  private trackPageView(measurementId: string, url: string): void {
    const win = this.document.defaultView;
    if (!win?.gtag) return;

    const path = url.split('?')[0] || '/';
    win.gtag('event', 'page_view', {
      send_to: measurementId,
      page_path: path,
      page_location: win.location.origin + path,
      page_title: this.document.title,
    });
  }
}

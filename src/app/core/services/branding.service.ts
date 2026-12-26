import { Injectable, inject, signal, computed } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Meta, Title } from '@angular/platform-browser';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { ApiResponse } from '../models';
import {
  normalizeTelephoneDisplay,
  normalizeWhatsappHref,
  telHrefFromPhone,
} from '../utils/contact-channels.util';

export interface PublicBrandingSocial {
  facebook?: string;
  twitter?: string;
  linkedin?: string;
  youtube?: string;
  instagram?: string;
  whatsapp?: string;
}

/** Public institute branding from GET /institutes/public/branding */
export interface PublicBrandingPayload {
  instituteId: string;
  code?: string;
  name: string;
  displayName: string;
  tagline?: string;
  logo?: string;
  favicon?: string;
  publicSiteUrl?: string;
  publicApiUrl?: string;
  contactInfo?: { email?: string; phone?: string; website?: string };
  address?: {
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    pincode?: string;
  };
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  twitterSite?: string;
  themeColorLight?: string;
  themeColorDark?: string;
  msTileColor?: string;
  defaultRobots?: string;
  metaAuthor?: string;
  geoRegion?: string;
  geoPlacename?: string;
  ogLocale?: string;
  manifestName?: string;
  manifestShortName?: string;
  manifestDescription?: string;
  manifestThemeColor?: string;
  manifestBackgroundColor?: string;
  adminSidebarTitle?: string;
  adminSidebarSubtitle?: string;
  adminFooterBrandLine?: string;
  adminFooterVersionLabel?: string;
  copyrightText?: string;
  social?: PublicBrandingSocial;
  llmsTxt?: string;
  llmsFullTxt?: string;
  htaccessBlock?: string;
  robotsTxt?: string;
  /** Organization + WebSite graphs: Admin JSON overrides or server-built from institute + social (see backend `buildPublicBrandingPayload`). */
  jsonLd?: {
    organization?: Record<string, unknown> | null;
    website?: Record<string, unknown> | null;
  };
  /** Comma-separated hostnames → 301 to publicSiteUrl (Apache; see GET …/htaccess). */
  canonicalRedirectHosts?: string;
  googleMapsUrl?: string;
  googleBusinessProfileUrl?: string;
  openingHours?: string;
  geoLatitude?: number;
  geoLongitude?: number;
}

@Injectable({ providedIn: 'root' })
export class BrandingService {
  private http = inject(HttpClient);
  private document = inject(DOCUMENT);
  private meta = inject(Meta);
  private title = inject(Title);
  private readonly base = environment.apiUrl;

  /** Loaded public branding; null = failed or not yet loaded */
  readonly payload = signal<PublicBrandingPayload | null>(null);

  /** Canonical site origin for links, JSON-LD, canonical URLs — from DB first. */
  readonly publicSiteUrl = computed(() => {
    const u = this.payload()?.publicSiteUrl?.trim();
    return u ? u.replace(/\/$/, '') : environment.siteUrl.replace(/\/$/, '');
  });

  /** Full public API base including `/api` when applicable — matches `environment.apiUrl`. */
  readonly publicApiUrl = computed(() => {
    const u = this.payload()?.publicApiUrl?.trim();
    if (u) return u.replace(/\/$/, '');
    return this.base.replace(/\/$/, '');
  });

  readonly siteName = computed(() => this.payload()?.displayName?.trim() || environment.siteName);

  readonly siteTagline = computed(() => this.payload()?.tagline?.trim() || '');

  readonly siteDescription = computed(
    () => this.payload()?.seoDescription?.trim() || environment.siteDescription,
  );

  readonly defaultTitle = computed(
    () => this.payload()?.seoTitle?.trim() || environment.seo.defaultTitle,
  );

  readonly defaultDescription = computed(
    () => this.payload()?.seoDescription?.trim() || environment.seo.defaultDescription,
  );

  readonly defaultKeywords = computed(
    () => this.payload()?.seoKeywords?.trim() || environment.seo.defaultKeywords,
  );

  readonly twitterSite = computed(
    () =>
      (this.payload()?.twitterSite || environment.seo.twitterSite || '').trim(),
  );

  readonly primaryPhone = computed(() => {
    const p = this.payload()?.contactInfo?.phone?.trim();
    const raw = p || environment.contact.phone[0] || '';
    return raw ? normalizeTelephoneDisplay(raw) : '';
  });

  readonly telHref = computed(() => telHrefFromPhone(this.primaryPhone()));

  readonly googleBusinessProfileUrl = computed(() => {
    // Reject malformed CMS values (e.g. a stray "S") — only real http(s) URLs win.
    const fromCms = this.payload()?.googleBusinessProfileUrl?.trim() || '';
    if (/^https?:\/\//i.test(fromCms)) return fromCms;
    return environment.googleBusinessProfileUrl || '';
  });

  readonly googleMapsUrl = computed(() => this.payload()?.googleMapsUrl?.trim() || '');

  /** Short location label for header chips — "Jaipur, Rajasthan" from the branding payload address. */
  readonly addressShort = computed(() => {
    const a = this.payload()?.address;
    return [a?.city, a?.state].filter(Boolean).join(', ');
  });

  readonly contactAddressLine = computed(() => {
    const a = this.payload()?.address;
    if (a) {
      const line = [a.street, a.city, a.state, a.pincode, a.country].filter(Boolean).join(', ');
      if (line.trim()) return line;
    }
    return (environment.contact.address || '').trim();
  });

  readonly primaryEmail = computed(() => {
    const e = this.payload()?.contactInfo?.email?.trim();
    return e || environment.contact.email || '';
  });

  readonly social = computed((): Required<PublicBrandingSocial> => {
    const s = this.payload()?.social || {};
    return {
      facebook: s.facebook?.trim() || environment.social.facebook || '',
      twitter: s.twitter?.trim() || environment.social.twitter || '',
      linkedin: s.linkedin?.trim() || environment.social.linkedin || '',
      youtube: s.youtube?.trim() || environment.social.youtube || '',
      instagram: s.instagram?.trim() || environment.social.instagram || '',
      whatsapp: normalizeWhatsappHref(
        s.whatsapp?.trim() || environment.social.whatsapp || '',
      ),
    };
  });

  readonly whatsappHref = computed(() => this.social().whatsapp);

  readonly jsonLdOrganization = computed(
    () => this.payload()?.jsonLd?.organization ?? null,
  );

  readonly jsonLdWebsite = computed(() => this.payload()?.jsonLd?.website ?? null);

  /** schema.org PostalAddress object from institute address (NAP consistency with GBP). */
  postalAddressSchema(): Record<string, unknown> | null {
    const addr = this.payload()?.address;
    if (!addr) return null;
    const street = addr.street?.trim() || '';
    const city = addr.city?.trim() || '';
    const state = addr.state?.trim() || '';
    const postal = addr.pincode?.trim() || '';
    const country = addr.country?.trim() || 'IN';
    if (!street && !city && !state && !postal) return null;
    return {
      '@type': 'PostalAddress',
      ...(street ? { streetAddress: street } : {}),
      ...(city ? { addressLocality: city } : {}),
      ...(state ? { addressRegion: state } : {}),
      ...(postal ? { postalCode: postal } : {}),
      addressCountry: country,
    };
  }

  /** City name for Service `areaServed` and local landing copy. */
  localityName(): string {
    return this.payload()?.address?.city?.trim() || this.payload()?.geoPlacename?.trim() || '';
  }

  /** Relative or absolute URL for `<img [src]>` — API `logo`, then static logo3. */
  readonly logoSrc = computed(() => {
    const path = this.payload()?.logo?.trim();
    if (path) return this.resolveAssetUrl(path);
    return environment.brandingFallback?.logoPath?.trim() || '';
  });

  readonly logoAbsoluteUrl = computed(() => {
    const path = this.payload()?.logo?.trim();
    const rel = path
      ? this.resolveAssetUrl(path)
      : environment.brandingFallback?.logoPath?.trim() || '';
    if (!rel) return '';
    if (rel.startsWith('http://') || rel.startsWith('https://')) return rel;
    const origin = this.publicSiteUrl();
    return rel.startsWith('/') ? `${origin}${rel}` : `${origin}/${rel}`;
  });

  private dynamicBrandIconPath(): string {
    const favicon = this.payload()?.favicon?.trim();
    if (favicon) return favicon;
    return this.payload()?.logo?.trim() || '';
  }

  /** Absolute URL to dynamic Web App Manifest from API. */
  manifestHref(): string {
    const b = this.base.replace(/\/$/, '');
    const id = environment.publicInstituteId?.trim();
    const q = id ? `?instituteId=${encodeURIComponent(id)}` : '';
    return `${b}/institutes/public/manifest${q}`;
  }

  load(): Observable<void> {
    const id = environment.publicInstituteId?.trim();
    const q = id ? `?instituteId=${encodeURIComponent(id)}` : '';
    const url = `${this.base}/institutes/public/branding${q}`;
    return this.http.get<ApiResponse<PublicBrandingPayload>>(url).pipe(
      tap((res) => {
        this.payload.set(res.data ?? null);
        this.applyFaviconLinks();
        this.applyManifestLink();
        this.applyShellMetaFromBranding();
      }),
      map(() => undefined),
      catchError(() => {
        this.payload.set(null);
        this.applyFaviconLinks();
        this.applyManifestLink();
        this.applyShellMetaFromBranding();
        return of(undefined);
      }),
    );
  }

  applyFaviconLinks(): void {
    const head = this.document?.head;
    if (!head) return;

    head.querySelectorAll('link[data-tm-branding="icon"], link[data-tm-branding="icon-fallback"]').forEach((el) => el.remove());

    const abs = (href: string) => this.toAbsoluteSiteUrl(href);
    const add = (rel: string, href: string, sizes?: string, type?: string) => {
      if (!href) return;
      const l = this.document.createElement('link');
      l.setAttribute('rel', rel);
      l.setAttribute('href', abs(href));
      l.setAttribute('data-tm-branding', 'icon');
      if (sizes) l.setAttribute('sizes', sizes);
      if (type) l.setAttribute('type', type);
      head.appendChild(l);
    };

    const dynamic = this.dynamicBrandIconPath();
    if (dynamic) {
      const href = this.resolveAssetUrl(dynamic);
      const mime = this.mimeTypeForAssetUrl(href);
      add('icon', href, '32x32', mime);
      add('icon', href, '16x16', mime);
      add('shortcut icon', href, undefined, mime);
      add('apple-touch-icon', href, '180x180', mime);
      this.setMsTileImage(abs(href));
      return;
    }

    const fb = environment.brandingFallback;
    if (!fb) return;

    add('icon', fb.faviconIco, 'any', 'image/x-icon');
    add('icon', fb.favicon32, '32x32', 'image/png');
    add('icon', fb.favicon16, '16x16', 'image/png');
    add('shortcut icon', fb.favicon32, undefined, 'image/png');
    add('apple-touch-icon', fb.appleTouchIcon, '180x180', 'image/png');
    this.setMsTileImage(abs(fb.icon192));
  }

  private setMsTileImage(content: string): void {
    const head = this.document?.head;
    if (!head || !content) return;
    let tile = this.document.querySelector('meta[name="msapplication-TileImage"]');
    if (!tile) {
      tile = this.document.createElement('meta');
      tile.setAttribute('name', 'msapplication-TileImage');
      head.appendChild(tile);
    }
    tile.setAttribute('content', content);
  }

  private toAbsoluteSiteUrl(href: string): string {
    if (!href) return '';
    if (href.startsWith('http://') || href.startsWith('https://')) return href;
    if (href.startsWith('/') && typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}${href}`;
    }
    return href;
  }

  private applyManifestLink(): void {
    const head = this.document?.head;
    if (!head) return;
    head.querySelectorAll('link[data-tm-branding="manifest"], link[data-tm-branding="icon-fallback"][rel="manifest"]').forEach((el) => el.remove());
    const href = this.payload()
      ? this.manifestHref()
      : environment.brandingFallback?.manifestPath?.trim() || this.manifestHref();
    const l = this.document.createElement('link');
    l.setAttribute('rel', 'manifest');
    l.setAttribute('href', href.startsWith('http') ? href : this.toAbsoluteSiteUrl(href));
    l.setAttribute('data-tm-branding', 'manifest');
    head.appendChild(l);
  }

  /**
   * Applies document-level meta from the institute record (index.html stays minimal).
   */
  private applyShellMetaFromBranding(): void {
    const p = this.payload();
    const head = this.document?.head;
    if (!head) return;

    head.querySelectorAll('meta[data-tm-branding="shell"], link[data-tm-branding="shell-preconnect"]').forEach((el) => el.remove());

    const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
      if (!content) return;
      const m = this.document.createElement('meta');
      m.setAttribute(attr, key);
      m.setAttribute('content', content);
      m.setAttribute('data-tm-branding', 'shell');
      head.appendChild(m);
    };

    const title = (p?.seoTitle || p?.displayName || environment.siteName || '').trim();
    if (title) this.title.setTitle(title);

    const desc = (p?.seoDescription || environment.siteDescription || '').trim();
    if (desc) setMeta('name', 'description', desc);

    const kw = (p?.seoKeywords || environment.seo.defaultKeywords || '').trim();
    if (kw) setMeta('name', 'keywords', kw);

    const robots = (p?.defaultRobots || environment.seo.defaultRobots || '').trim();
    if (robots) setMeta('name', 'robots', robots);

    const author = (p?.metaAuthor || p?.displayName || environment.siteName || '').trim();
    if (author) {
      setMeta('name', 'author', author);
      setMeta('name', 'publisher', author);
    }

    const ogName = (p?.displayName || environment.siteName || '').trim();
    if (ogName) setMeta('property', 'og:site_name', ogName);

    setMeta('property', 'og:type', 'website');
    setMeta('name', 'twitter:card', 'summary_large_image');

    const loc = (p?.ogLocale || 'en_IN').trim();
    if (loc) setMeta('property', 'og:locale', loc);

    const gr = (p?.geoRegion || '').trim();
    if (gr) setMeta('name', 'geo.region', gr);

    const gp = (p?.geoPlacename || '').trim();
    if (gp) setMeta('name', 'geo.placename', gp);

    setMeta('name', 'mobile-web-app-capable', 'yes');
    setMeta('name', 'apple-mobile-web-app-capable', 'yes');
    setMeta('name', 'apple-mobile-web-app-status-bar-style', 'default');
    setMeta('name', 'format-detection', 'telephone=yes');
    setMeta('name', 'color-scheme', 'light dark');
    setMeta('name', 'msapplication-config', 'none');

    const light = (p?.themeColorLight || environment.shell.themeColorLight || '').trim();
    const dark = (p?.themeColorDark || environment.shell.themeColorDark || '').trim();
    if (light) {
      const m = this.document.createElement('meta');
      m.setAttribute('name', 'theme-color');
      m.setAttribute('content', light);
      m.setAttribute('media', '(prefers-color-scheme: light)');
      m.setAttribute('data-tm-branding', 'shell');
      head.appendChild(m);
    }
    if (dark) {
      const m = this.document.createElement('meta');
      m.setAttribute('name', 'theme-color');
      m.setAttribute('content', dark);
      m.setAttribute('media', '(prefers-color-scheme: dark)');
      m.setAttribute('data-tm-branding', 'shell');
      head.appendChild(m);
    }

    const tile = (p?.msTileColor || environment.shell.msTileColor || '').trim();
    if (tile) setMeta('name', 'msapplication-TileColor', tile);

    const appTitle = (p?.displayName || environment.siteName || '').trim();
    if (appTitle) {
      setMeta('name', 'apple-mobile-web-app-title', appTitle);
      setMeta('name', 'application-name', appTitle);
    }

    const apiOrigin = this.base.replace(/\/?api\/?$/i, '');
    if (apiOrigin.startsWith('http')) {
      const addPre = (href: string) => {
        const l = this.document.createElement('link');
        l.setAttribute('rel', 'preconnect');
        l.setAttribute('href', href);
        l.setAttribute('data-tm-branding', 'shell-preconnect');
        head.appendChild(l);
      };
      try {
        const u = new URL(apiOrigin);
        addPre(`${u.protocol}//${u.host}`);
      } catch {
        /* ignore */
      }
    }
  }

  resolveAssetUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    if (path.startsWith('/images/') || path.startsWith('images/')) {
      return path.startsWith('/') ? path : `/${path}`;
    }
    const origin = this.base.replace(/\/?api\/?$/i, '');
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return `${origin}${normalized}`;
  }

  private mimeTypeForAssetUrl(url: string): string {
    const x = url.split('?')[0]?.toLowerCase() || '';
    if (x.endsWith('.webp')) return 'image/webp';
    if (x.endsWith('.svg')) return 'image/svg+xml';
    if (x.endsWith('.jpg') || x.endsWith('.jpeg')) return 'image/jpeg';
    if (x.endsWith('.ico')) return 'image/x-icon';
    return 'image/png';
  }
}

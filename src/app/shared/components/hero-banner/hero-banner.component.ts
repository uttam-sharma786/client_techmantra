import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  OnDestroy,
  effect,
  input,
  output,
  inject,
  signal,
  computed,
  PLATFORM_ID,
  NgZone,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SafeHtml } from '@angular/platform-browser';
import { Subscription, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

import { ApiService } from '../../../core/services/api.service';
import { BrandingService } from '../../../core/services/branding.service';
import { PageItem, ServiceCategory } from '../../../core/models';
import {
  API_CONFIG,
  CAROUSEL_CONFIG,
  HOME_HERO_BACKGROUND_VIDEO,
  NAV_ICONS,
} from '../../../core/constants';
import { alignPublicCoursesOnly } from '../../../core/utils/catalog-scope.util';
import {
  WorkshopCountdown,
  WorkshopMeta,
  getWorkshopMeta,
  formatWorkshopDateRange,
  formatWorkshopTime,
  calculateWorkshopCountdown,
} from '../../../core/utils/workshop.util';
import { environment } from '../../../../environments/environment';

export interface HeroBannerFallback {
  title: string;
  subtitle: string;
  description: string;
  badge: string;
  image: string;
  ctaText: string;
  ctaSecondaryText: string;
}

interface BannerData {
  title: string;
  subtitle: string;
  description: string;
  content: SafeHtml | string;
  hasContent: boolean;
  badge: string;
  image: string;
  video: string;
  ctaText: string;
  ctaSecondaryText: string;
  /** CMS-managed CTA targets — empty falls back to lead-form (primary) / ctaSecondaryRoute input. */
  ctaLink: string;
  ctaSecondaryLink: string;
}

@Component({
  selector: 'app-hero-banner',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './hero-banner.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroBannerComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly branding = inject(BrandingService);
  private readonly ngZone = inject(NgZone);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private subscriptions = new Subscription();

  readonly categorySlug = input('banner');
  /** Optional override — unset fields resolve from the branding API payload. */
  readonly fallback = input<HeroBannerFallback | null>(null);
  /**
   * Pre-API render copy: caller override → branding payload (siteName/tagline/
   * seoDescription). No hardcoded marketing copy lives here — all admin-managed.
   */
  private readonly resolvedFallback = computed<HeroBannerFallback>(() => {
    const f = this.fallback();
    return {
      title: f?.title?.trim() || this.branding.siteName(),
      subtitle: f?.subtitle?.trim() || this.branding.siteTagline(),
      description: f?.description?.trim() || this.branding.siteDescription(),
      badge: f?.badge?.trim() || '',
      image: f?.image?.trim() || '',
      ctaText: f?.ctaText?.trim() || 'Apply Now',
      ctaSecondaryText: f?.ctaSecondaryText?.trim() || 'Learn More',
    };
  });
  readonly ctaSecondaryRoute = input('/courses');
  readonly showCourseCarousel = input(false);
  readonly showLogoMarquee = input(false);
  readonly compact = input(false);
  readonly align = input<'left' | 'center'>('center');
  readonly showWorkshopCountdown = input(false);
  readonly upcomingWorkshopItem = input<PageItem | null>(null);
  readonly customBannerPages = input<PageItem[] | null>(null);
  readonly countdownData = input<WorkshopCountdown | null>(null);
  /** Logo marquee items — e.g. tech-stack/partner pages from the CMS; empty hides the strip. */
  readonly marqueeItems = input<PageItem[]>([]);
  readonly ctaClick = output<void>();
  readonly registerWorkshop = output<PageItem>();

  getWorkshopMeta = getWorkshopMeta;
  formatWorkshopDateRange = formatWorkshopDateRange;
  formatWorkshopTime = formatWorkshopTime;
  calculateWorkshopCountdown = calculateWorkshopCountdown;

  /** Resolved marquee logos from `marqueeItems` — deduped, image-first, title fallback. */
  readonly marqueeLogos = computed<{ src: string; alt: string }[]>(() => {
    const seen = new Set<string>();
    const out: { src: string; alt: string }[] = [];
    for (const item of this.marqueeItems()) {
      const raw = String(item.image || item.banner || '').trim();
      if (!raw) continue;
      const src = this.resolveHeroImageUrl(raw);
      if (!src || seen.has(src)) continue;
      seen.add(src);
      out.push({ src, alt: item.title || 'Logo' });
    }
    return out;
  });

  /**
   * Seamless logo marquee — the full logo set is rendered `marqueeCopies` times
   * inside a `w-max` track animated translateX(0 → -50%). Copies are sized so
   * half the track always covers the viewport (no dead space on wide screens)
   * and the -50% loop boundary lands exactly on a set boundary. Scroll speed
   * stays constant regardless of logo count; pure CSS so it never sticks on
   * touch and auto-pauses in hidden tabs.
   */
  private readonly viewportWidth = signal(1280);
  readonly marqueePaused = signal(false);
  /** Conservative min footprint per item (smallest icon + gap) — sizes copies. */
  private static readonly MARQUEE_MIN_ITEM_PX = 64;
  /** Typical footprint per item (max-w 110px + gap) — used for scroll speed only. */
  private static readonly MARQUEE_EST_ITEM_PX = 150;
  /** Scroll speed (px/s) — constant regardless of logo count or viewport. */
  private static readonly MARQUEE_SPEED_PX_S = 55;

  /** Even repeat count — each half of the track must be ≥ viewport width. */
  readonly marqueeCopies = computed(() => {
    const count = this.marqueeLogos().length;
    if (!count) return 0;
    const setsPerHalf = Math.max(
      1,
      Math.min(12, Math.ceil(this.viewportWidth() / (count * HeroBannerComponent.MARQUEE_MIN_ITEM_PX))),
    );
    return setsPerHalf * 2;
  });

  /** Flat render list — the logo set repeated `marqueeCopies` times. */
  readonly marqueeTrackLogos = computed(() => {
    const logos = this.marqueeLogos();
    const copies = this.marqueeCopies();
    if (!logos.length || !copies) return [] as { src: string; alt: string; key: string }[];
    const out: { src: string; alt: string; key: string }[] = [];
    for (let c = 0; c < copies; c++) {
      for (let i = 0; i < logos.length; i++) {
        const logo = logos[i];
        out.push({ ...logo, key: `${c}-${i}-${logo.src}` });
      }
    }
    return out;
  });

  /** One loop duration — keeps px/s constant as the set/track size changes. */
  readonly marqueeDurationMs = computed(() => {
    const halfItems = this.marqueeLogos().length * (this.marqueeCopies() / 2);
    return Math.round(
      ((halfItems * HeroBannerComponent.MARQUEE_EST_ITEM_PX) / HeroBannerComponent.MARQUEE_SPEED_PX_S) * 1000,
    );
  });

  bannerPages = signal<PageItem[]>([]);
  currentBannerIndex = signal(0);
  isTransitioning = signal(false);
  bannerAutoplayPaused = signal(false);
  bannerReducedMotion = signal(false);
  heroBanner = signal<BannerData | null>(null);

  readonly activeWorkshop = computed<PageItem | null>(() => {
    const pages = this.bannerPages();
    if (pages.length > 0) {
      const idx = this.currentBannerIndex() % pages.length;
      return pages[idx] || null;
    }
    return this.upcomingWorkshopItem();
  });

  readonly activeWorkshopMeta = computed(() => getWorkshopMeta(this.activeWorkshop()));
  readonly activeWorkshopDateRange = computed(() => formatWorkshopDateRange(this.activeWorkshopMeta()));
  readonly activeWorkshopTime = computed(() => formatWorkshopTime(this.activeWorkshopMeta()));
  readonly activeWorkshopCountdown = computed(() => {
    if (this.countdownData() && !this.customBannerPages()?.length) {
      return this.countdownData();
    }
    return calculateWorkshopCountdown(this.activeWorkshopMeta().startAt);
  });

  readonly isCurrentSlideNearestUpcoming = computed<boolean>(() => {
    if (!this.showWorkshopCountdown()) return false;
    const current = this.activeWorkshop();
    const nearest = this.upcomingWorkshopItem();
    if (!current || !nearest) return false;
    const currentId = String(current._id || (current as any).id || current.slug || '').trim().toLowerCase();
    const nearestId = String(nearest._id || (nearest as any).id || nearest.slug || '').trim().toLowerCase();
    return currentId.length > 0 && currentId === nearestId;
  });

  readonly heroBannerDisplay = computed<BannerData>(() => {
    const b = this.heroBanner();
    if (b) return b;

    const w = this.activeWorkshop();
    if (this.showWorkshopCountdown() && w) {
      const meta = getWorkshopMeta(w);
      const img = this.api.getPageImageUrl(w);
      return {
        title: w.title || '',
        subtitle: w.subtitle || '',
        description: this.api.getPageShortDesc(w) || this.api.getPageExcerpt(w),
        content: w.content ? this.api.getSafeHtml(w.content) : '',
        hasContent: !!w.content,
        badge: 'Live Workshop',
        image: img || '',
        video: (w as any).video || '',
        ctaText: 'Register Now',
        ctaSecondaryText: 'Browse Workshops',
        ctaLink: '',
        ctaSecondaryLink: '',
      };
    }

    return {
      title: this.resolvedFallback().title || '',
      subtitle: this.resolvedFallback().subtitle || '',
      description: this.resolvedFallback().description || '',
      content: '' as SafeHtml | string,
      hasContent: false,
      badge: this.resolvedFallback().badge || '',
      image: this.resolvedFallback().image || '',
      video: '',
      ctaText: this.resolvedFallback().ctaText || 'Register Now',
      ctaSecondaryText: this.resolvedFallback().ctaSecondaryText || 'Browse Workshops',
      ctaLink: '',
      ctaSecondaryLink: '',
    };
  });

  typedFirstWord = signal('');
  titleRest = signal('');
  titleFirstWordTarget = signal('');
  showTitleCaret = computed(
    () =>
      this.titleFirstWordTarget().length > 0 &&
      this.typedFirstWord().length < this.titleFirstWordTarget().length,
  );

  readonly heroBackgroundVideo = computed(() => {
    const fromBanner = String(this.heroBanner()?.video || '').trim();
    if (fromBanner) return fromBanner;
    if (this.categorySlug() === 'banner') return HOME_HERO_BACKGROUND_VIDEO.trim();
    return '';
  });

  readonly heroSlideImages = computed(() => {
    const pages = this.bannerPages();
    if (pages.length > 0) {
      return pages.map((page, index) => ({
        id: String(page._id || page.slug || `hero-slide-${index}`),
        url: this.resolveHeroImageUrl(this.resolveBannerImagePath(page) || ''),
        alt: page.title || 'Banner',
      }));
    }
    const fb = this.heroBannerDisplay();
    const url = this.resolveHeroImageUrl(fb.image || '');
    if (!url) return [] as { id: string; url: string; alt: string }[];
    return [{ id: 'hero-fallback', url, alt: fb.title || 'Banner' }];
  });

  readonly visibleHeroSlideImages = computed(() => {
    const slides = this.heroSlideImages();
    if (slides.length <= 2) return slides.map((slide, renderIndex) => ({ ...slide, renderIndex }));
    const activeIndex = Math.min(this.currentBannerIndex(), slides.length - 1);
    const nextIndex = (activeIndex + 1) % slides.length;
    return [activeIndex, nextIndex].map((renderIndex) => ({ ...slides[renderIndex], renderIndex }));
  });

  private readonly _serviceCategories = signal<ServiceCategory[]>([]);

  readonly sliderCourses = computed<{ name: string; slug: string }[]>(() => {
    const dynamic = this._serviceCategories().flatMap((cat) =>
      cat.services.map((s) => ({ name: s.name, slug: (s.slug || '').trim() })),
    );
    const seenSlug = new Set<string>();
    const seenName = new Set<string>();
    const out: { name: string; slug: string }[] = [];
    for (const row of dynamic) {
      const slug = (row.slug || '').trim();
      const name = (row.name || '').trim();
      if (slug) {
        const k = slug.toLowerCase();
        if (seenSlug.has(k)) continue;
        seenSlug.add(k);
        out.push({ name: row.name, slug });
      } else {
        const k = name.toLowerCase();
        if (!k || seenName.has(k)) continue;
        seenName.add(k);
        out.push({ name: row.name, slug: '' });
      }
    }
    return out;
  });

  readonly heroCarouselCourses = computed<{ name: string; slug: string; key: string }[]>(() =>
    this.sliderCourses().map((course, index) => ({
      ...course,
      key: `${course.slug || course.name}-${index}`,
    })),
  );

  heroCoursePageIndex = signal(0);
  heroCoursePageSize = signal(6);
  heroCoursePageCount = computed(() => {
    const total = this.heroCarouselCourses().length;
    const size = Math.max(1, this.heroCoursePageSize());
    return Math.max(1, Math.ceil(total / size));
  });
  heroCoursePageIndices = computed(() =>
    Array.from({ length: this.heroCoursePageCount() }, (_, i) => i),
  );
  visibleHeroCourses = computed(() => {
    const rows = this.heroCarouselCourses();
    if (!rows.length) return [] as { name: string; slug: string; key: string }[];
    const size = Math.max(1, this.heroCoursePageSize());
    const maxPage = Math.max(0, Math.ceil(rows.length / size) - 1);
    const page = Math.min(this.heroCoursePageIndex(), maxPage);
    return rows.slice(page * size, page * size + size);
  });

  private readonly bannerAutoplayMs = CAROUSEL_CONFIG.BANNER_AUTOPLAY_MS;
  private bannerInterval: ReturnType<typeof setInterval> | null = null;
  private heroCourseInterval: ReturnType<typeof setInterval> | null = null;
  private titleTypingTimeouts: ReturnType<typeof setTimeout>[] = [];
  private bannerTransitionTimeouts: ReturnType<typeof setTimeout>[] = [];
  private visibilityChangeHandler: (() => void) | null = null;
  private resizeHandler: (() => void) | null = null;
  private reducedMotionMql: MediaQueryList | null = null;
  private reducedMotionHandler: (() => void) | null = null;
  private heroBannerPointerStartX: number | null = null;
  private heroBannerPointerId: number | null = null;
  private heroCoursePointerStartX: number | null = null;
  private heroCoursePointerId: number | null = null;

  heroEnterDelay(ms: number): string { return `${ms}ms`; }

  onHeroVideoReady(event: Event): void {
    const video = event.target as HTMLVideoElement | null;
    if (!video) return;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    if (video.paused) void video.play().catch(() => {});
  }

  /** Replaces ngOnChanges: react to late-bound inputs after OnInit. */
  private readonly onCustomBannerPages = effect(() => {
    const pages = this.customBannerPages();
    if (pages && pages.length > 0) {
      this.bannerPages.set(pages);
      this.currentBannerIndex.set(0);
      this.heroBanner.set(this.mapHeroBanner(pages[0]));
      this.startFirstWordTyping(pages[0].title || '');
      this.startBannerRotation();
    }
  });

  private categorySlugFirstEffect = true;
  private readonly onCategorySlugChange = effect(() => {
    this.categorySlug(); // track
    if (this.categorySlugFirstEffect) {
      this.categorySlugFirstEffect = false;
      return;
    }
    if (!this.customBannerPages()?.length) {
      this.heroBanner.set(null);
      this.startFirstWordTyping(this.resolvedFallback().title);
      this.loadBannerData();
    }
  });

  ngOnInit(): void {
    this.startFirstWordTyping(this.resolvedFallback().title);
    if (this.isBrowser) {
      this.viewportWidth.set(window.innerWidth || 1280);
      // Track reduced-motion live so OS setting changes apply without reload.
      this.reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.bannerReducedMotion.set(this.reducedMotionMql.matches);
      this.reducedMotionHandler = () => {
        this.bannerReducedMotion.set(this.reducedMotionMql!.matches);
        this.startBannerRotation();
      };
      this.reducedMotionMql.addEventListener('change', this.reducedMotionHandler);

      // Pause ALL autoplay when the tab is hidden, resume on return.
      this.visibilityChangeHandler = () => {
        if (document.hidden) {
          this.bannerAutoplayPaused.set(true);
          if (this.bannerInterval) { clearInterval(this.bannerInterval); this.bannerInterval = null; }
          if (this.heroCourseInterval) { clearInterval(this.heroCourseInterval); this.heroCourseInterval = null; }
        } else {
          this.bannerAutoplayPaused.set(false);
          this.startBannerRotation();
          this.startHeroCourseRotation();
        }
      };
      document.addEventListener('visibilitychange', this.visibilityChangeHandler);
    }
    this.loadBannerData();
    if (this.showCourseCarousel() || this.showLogoMarquee()) {
      this.setupCourseCarouselResponsive();
    }
    if (this.showCourseCarousel()) {
      this.loadCourseCarouselData();
    }
  }

  /** Hover pause — CSS play-state toggle, guarded to real hover pointers. */
  pauseMarquee(): void {
    if (!this.canHoverPause()) return;
    this.marqueePaused.set(true);
  }

  resumeMarquee(): void {
    if (!this.canHoverPause()) return;
    this.marqueePaused.set(false);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    if (this.bannerInterval) { clearInterval(this.bannerInterval); this.bannerInterval = null; }
    if (this.heroCourseInterval) { clearInterval(this.heroCourseInterval); this.heroCourseInterval = null; }
    if (this.isBrowser && this.visibilityChangeHandler) {
      document.removeEventListener('visibilitychange', this.visibilityChangeHandler);
    }
    if (this.reducedMotionMql && this.reducedMotionHandler) {
      this.reducedMotionMql.removeEventListener('change', this.reducedMotionHandler);
    }
    if (this.resizeHandler && this.isBrowser) window.removeEventListener('resize', this.resizeHandler);
    this.clearTitleTyping();
    this.clearBannerTransitionTimeouts();
  }

  onCtaClicked(): void {
    if (this.showWorkshopCountdown() && this.activeWorkshop()) {
      this.registerWorkshop.emit(this.activeWorkshop()!);
    }
    this.ctaClick.emit();
  }

  /**
   * Hover pause only applies to real hover pointers (mouse/trackpad).
   * On touch devices a tap fires mouseenter without a matching mouseleave,
   * which would leave autoplay stuck paused — the reported "doesn't auto-run"
   * bug. `(hover: hover) and (pointer: fine)` is the standard guard.
   */
  private readonly canHoverPause = () =>
    this.isBrowser && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  pauseBannerAutoplay(): void {
    if (!this.canHoverPause()) return;
    this.bannerAutoplayPaused.set(true);
    if (this.bannerInterval) { clearInterval(this.bannerInterval); this.bannerInterval = null; }
  }

  resumeBannerAutoplay(): void {
    if (!this.canHoverPause()) return;
    if (this.isBrowser && document.hidden) return;
    this.bannerAutoplayPaused.set(false);
    this.startBannerRotation();
  }

  startBannerRotation(): void {
    if (this.bannerInterval) { clearInterval(this.bannerInterval); this.bannerInterval = null; }
    if (this.bannerPages().length < 2 || this.bannerAutoplayPaused() || this.bannerReducedMotion()) return;
    this.ngZone.runOutsideAngular(() => {
      this.bannerInterval = setInterval(() => { this.ngZone.run(() => this.nextBanner(true)); }, this.bannerAutoplayMs);
    });
  }

  /** Autoplay interval — exposed for the active-dot progress animation. */
  readonly autoplayMs = CAROUSEL_CONFIG.BANNER_AUTOPLAY_MS;

  /** True when autoplay is actively cycling (for the play/pause control). */
  readonly bannerAutoplayRunning = computed(
    () => this.bannerPages().length > 1 && !this.bannerAutoplayPaused() && !this.bannerReducedMotion()
  );

  /** Play/pause toggle — user-initiated, works on all devices (bypasses the hover-only pause guard). */
  toggleBannerAutoplay(): void {
    const next = !this.bannerAutoplayPaused();
    this.bannerAutoplayPaused.set(next);
    if (next) {
      if (this.bannerInterval) { clearInterval(this.bannerInterval); this.bannerInterval = null; }
    } else if (!(this.isBrowser && document.hidden)) {
      this.startBannerRotation();
    }
  }

  /** Keyboard navigation — Arrow keys + Home (first slide) per WAI-ARIA carousel pattern. */
  onBannerKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft') { event.preventDefault(); this.prevBanner(); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); this.nextBanner(); }
    else if (event.key === 'Home') { event.preventDefault(); this.goToBanner(0); }
    else if (event.key === 'End') { event.preventDefault(); this.goToBanner(this.bannerPages().length - 1); }
  }

  nextBanner(fromAutoplay = false): void {
    const banners = this.bannerPages();
    if (!banners.length) return;
    this.updateCurrentBanner((this.currentBannerIndex() + 1) % banners.length, { instantTitle: fromAutoplay });
    this.startBannerRotation();
  }

  prevBanner(): void {
    const banners = this.bannerPages();
    if (!banners.length) return;
    const i = this.currentBannerIndex() - 1;
    this.updateCurrentBanner(i < 0 ? banners.length - 1 : i);
    this.startBannerRotation();
  }

  goToBanner(index: number): void {
    const banners = this.bannerPages();
    if (!banners.length || index < 0 || index >= banners.length) return;
    this.updateCurrentBanner(index);
    this.startBannerRotation();
  }

  onHeroBannerPointerDown(event: PointerEvent): void {
    this.heroBannerPointerStartX = event.clientX;
    this.heroBannerPointerId = event.pointerId;
  }

  onHeroBannerPointerUp(event: PointerEvent): void {
    if (this.heroBannerPointerStartX === null) return;
    if (this.heroBannerPointerId !== null && event.pointerId !== this.heroBannerPointerId) return;
    const deltaX = event.clientX - this.heroBannerPointerStartX;
    if (deltaX <= -CAROUSEL_CONFIG.SWIPE_THRESHOLD_PX) this.nextBanner();
    else if (deltaX >= CAROUSEL_CONFIG.SWIPE_THRESHOLD_PX) this.prevBanner();
    this.heroBannerPointerStartX = null;
    this.heroBannerPointerId = null;
  }

  onHeroBannerPointerCancel(): void {
    this.heroBannerPointerStartX = null;
    this.heroBannerPointerId = null;
  }

  nextHeroCoursePage(): void {
    const next = this.heroCoursePageIndex() + 1;
    this.heroCoursePageIndex.set(next >= this.heroCoursePageCount() ? 0 : next);
  }

  prevHeroCoursePage(): void {
    const prev = this.heroCoursePageIndex() - 1;
    this.heroCoursePageIndex.set(prev < 0 ? this.heroCoursePageCount() - 1 : prev);
    this.startHeroCourseRotation();
  }

  goToHeroCoursePage(index: number): void {
    this.heroCoursePageIndex.set(Math.max(0, Math.min(index, this.heroCoursePageCount() - 1)));
    this.startHeroCourseRotation();
  }

  onHeroCoursePointerDown(event: PointerEvent): void {
    this.heroCoursePointerStartX = event.clientX;
    this.heroCoursePointerId = event.pointerId;
  }

  onHeroCoursePointerUp(event: PointerEvent): void {
    if (this.heroCoursePointerStartX === null) return;
    if (this.heroCoursePointerId !== null && event.pointerId !== this.heroCoursePointerId) return;
    const deltaX = event.clientX - this.heroCoursePointerStartX;
    if (deltaX <= -CAROUSEL_CONFIG.SWIPE_THRESHOLD_PX) { this.nextHeroCoursePage(); this.startHeroCourseRotation(); }
    else if (deltaX >= CAROUSEL_CONFIG.SWIPE_THRESHOLD_PX) this.prevHeroCoursePage();
    this.heroCoursePointerStartX = null;
    this.heroCoursePointerId = null;
  }

  onHeroCoursePointerCancel(): void {
    this.heroCoursePointerStartX = null;
    this.heroCoursePointerId = null;
  }

  startHeroCourseRotation(): void {
    if (this.heroCourseInterval) { clearInterval(this.heroCourseInterval); this.heroCourseInterval = null; }
    if (this.heroCoursePageCount() < 2) return;
    this.ngZone.runOutsideAngular(() => {
      this.heroCourseInterval = setInterval(() => { this.ngZone.run(() => this.nextHeroCoursePage()); }, CAROUSEL_CONFIG.BANNER_AUTOPLAY_MS);
    });
  }

  private loadBannerData(): void {
    if (this.customBannerPages() && this.customBannerPages()!.length > 0) {
      const pages = this.customBannerPages()!;
      this.bannerPages.set(pages);
      const firstBanner = pages[0];
      if (firstBanner) {
        this.currentBannerIndex.set(0);
        this.heroBanner.set(this.mapHeroBanner(firstBanner));
        this.startFirstWordTyping(firstBanner.title || '');
      }
      this.startBannerRotation();
      return;
    }

    this.subscriptions.add(
      this.api.getPagesByCategorySlug(this.categorySlug(), {
        limit: API_CONFIG.HOME_BANNERS_LIMIT,
        status: 'published',
        live: true,
        sort: 'newest',
      }).pipe(
        map((items) => this.resolveHeroBannerSlides(items)),
        catchError(() => of(this.resolveHeroBannerSlides([]))),
      ).subscribe({
        next: (banners: PageItem[]) => {
          this.bannerPages.set(banners);
          const firstBanner = banners[0] || null;
          if (firstBanner) {
            this.currentBannerIndex.set(0);
            this.heroBanner.set(this.mapHeroBanner(firstBanner));
            this.startFirstWordTyping(firstBanner.title || '');
          }
          this.startBannerRotation();
        },
      }),
    );
  }

  private loadCourseCarouselData(): void {
    this.subscriptions.add(
      this.api.getPublicCatalogData().pipe(
        catchError(() => of({ streams: [], courses: [] as PageItem[] }))
      ).subscribe({
        next: ({ courses, streams }) => {
          const aligned = alignPublicCoursesOnly(courses || [], environment.publicInstituteId);
          const streamsSorted = [...(streams || [])].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
          const grouped: ServiceCategory[] = [];
          for (const st of streamsSorted) {
            const sid = String(st._id ?? st.id ?? '');
            if (!sid) continue;
            const sc = aligned.filter(
              c => String(this.api.extractId((c as { streamId?: string | { _id?: string } }).streamId) || '') === sid
            );
            if (!sc.length) continue;
            grouped.push({
              id: sid, name: st.name || 'Programs', icon: NAV_ICONS.COURSES,
              description: '', color: 'text-gold-600',
              services: sc.map(p => ({ id: p._id || '', name: p.title, description: '', icon: '', slug: p.slug, features: [], duration: '', image: '' })),
            });
          }
          if (!grouped.length) {
            const fb = aligned.map(p => ({ id: p._id || '', name: p.title, description: '', icon: '', slug: p.slug, features: [], duration: '', image: '' }));
            if (fb.length) grouped.push({ id: 'programs', name: 'Programs', icon: NAV_ICONS.COURSES, description: '', color: 'text-gold-600', services: fb });
          }
          this._serviceCategories.set(grouped);
          this.heroCoursePageIndex.set(0);
          this.startHeroCourseRotation();
        },
      })
    );
  }

  private setupCourseCarouselResponsive(): void {
    if (!this.isBrowser) return;
    const update = () => {
      const w = window.innerWidth || 1280;
      this.viewportWidth.set(w);
      this.heroCoursePageSize.set(w < 640 ? 2 : w < 1024 ? 4 : 6);
      const max = Math.max(0, this.heroCoursePageCount() - 1);
      if (this.heroCoursePageIndex() > max) this.heroCoursePageIndex.set(max);
    };
    update();
    this.resizeHandler = update;
    window.addEventListener('resize', update, { passive: true });
  }

  private updateCurrentBanner(index: number, opts?: { instantTitle?: boolean }): void {
    const banners = this.bannerPages();
    if (!banners.length) return;
    this.clearBannerTransitionTimeouts();
    this.isTransitioning.set(true);
    const t1 = setTimeout(() => {
      const bp = banners[index];
      this.heroBanner.set(this.mapHeroBanner(bp));
      this.currentBannerIndex.set(index);
      if (opts?.instantTitle) this.setHeroTitleInstant(bp.title || '');
      else this.startFirstWordTyping(bp.title || '');
      const t2 = setTimeout(() => { this.isTransitioning.set(false); }, 50);
      this.bannerTransitionTimeouts.push(t2);
    }, 280);
    this.bannerTransitionTimeouts.push(t1);
  }

  private mapHeroBanner(page: PageItem): BannerData {
    const p = page as PageItem & {
      shortDescription?: string; video?: string; backgroundVideo?: string;
      ctaText?: string; primaryCtaText?: string; buttonText?: string;
      ctaSecondaryText?: string; secondaryCtaText?: string; buttonSecondaryText?: string;
      badge?: string; tag?: string; pill?: string;
      metadata?: { hero?: Record<string, unknown> };
    };
    const heroMeta = p.metadata?.hero || {};
    const metaStr = (key: string) => { const v = heroMeta[key]; return typeof v === 'string' ? v.trim() : ''; };
    const rawContent = String(p.content || p.desc || '').trim();
    const plain = this.api.stripHtml(rawContent).replace(/\s+/g, ' ').trim();
    const short = this.api.getPageShortDesc(p);
    const description = short || plain;
    const showContent = !!short && !!plain && plain.toLowerCase() !== short.toLowerCase();
    const rawVideo = String(p.video || p.backgroundVideo || metaStr('video') || '').trim();
    return {
      title: String(p.title || '').trim(),
      subtitle: String(p.subtitle || '').trim(),
      description,
      content: showContent ? (this.api.getSafeHtml(rawContent) as SafeHtml) : '',
      hasContent: showContent,
      badge: p.badge || p.tag || p.pill || metaStr('badge'),
      image: this.resolveBannerImagePath(p),
      video: rawVideo ? this.api.getImageUrl(rawVideo) : '',
      ctaText: p.ctaText || p.primaryCtaText || p.buttonText || metaStr('ctaText') || 'Apply Now',
      ctaSecondaryText: p.ctaSecondaryText || p.secondaryCtaText || p.buttonSecondaryText || metaStr('ctaSecondaryText') || this.resolvedFallback().ctaSecondaryText,
      ctaLink: String((p as any).ctaLink || (p as any).primaryCtaLink || metaStr('ctaLink') || '').trim(),
      ctaSecondaryLink: String((p as any).ctaSecondaryLink || (p as any).secondaryCtaLink || metaStr('ctaSecondaryLink') || '').trim(),
    };
  }

  private resolveHeroBannerSlides(apiPages: PageItem[]): PageItem[] {
    const rows = (apiPages || []).filter((page) => {
      const status = String((page as { status?: string | number }).status || '').toLowerCase();
      const active = (page as { isActive?: boolean }).isActive;
      const video = String((page as { video?: string }).video || '').trim();
      if (active === false) return false;
      if (status && status !== 'published' && status !== 'active' && status !== '1') return false;
      return !!(page.title || page.subtitle || page.banner || page.image || video);
    });
    const sorted = this.sortBannerPages(rows);
    if (sorted.length > 0) return sorted;
    return [{
      _id: 'hero-category-fallback',
      slug: 'hero-category-fallback',
      title: this.resolvedFallback().title,
      subtitle: this.resolvedFallback().subtitle,
      shortDesc: this.resolvedFallback().description,
      banner: this.resolvedFallback().image,
      image: this.resolvedFallback().image,
      status: 'published',
      metadata: { hero: { badge: this.resolvedFallback().badge, ctaText: this.resolvedFallback().ctaText, ctaSecondaryText: this.resolvedFallback().ctaSecondaryText, order: 1 } },
    } as unknown as PageItem];
  }

  private sortBannerPages(pages: PageItem[]): PageItem[] {
    return [...pages].sort((a, b) => {
      const oA = Number((a as { metadata?: { hero?: { order?: number } }; order?: number }).metadata?.hero?.order ?? (a as { order?: number }).order ?? 999);
      const oB = Number((b as { metadata?: { hero?: { order?: number } }; order?: number }).metadata?.hero?.order ?? (b as { order?: number }).order ?? 999);
      if (oA !== oB) return oA - oB;
      return new Date((b as { createdAt?: string }).createdAt || 0).getTime() - new Date((a as { createdAt?: string }).createdAt || 0).getTime();
    });
  }

  private resolveBannerImagePath(page: PageItem): string {
    return this.api.getPageImageUrl(page);
  }

  private resolveHeroImageUrl(raw: string): string {
    return this.api.getImageUrl(raw.trim());
  }

  private startFirstWordTyping(fullTitle: string): void {
    this.clearTitleTyping();
    const t = (fullTitle || '').trim();
    const match = t.match(/^(\S+)([\s\S]*)$/);
    const first = match?.[1] ?? '';
    const rest = match?.[2] ?? '';
    this.titleFirstWordTarget.set(first);
    this.typedFirstWord.set('');
    if (!first) { this.titleRest.set(t); return; }
    this.titleRest.set(rest);
    let i = 0;
    const typeStep = () => {
      i += 1;
      this.typedFirstWord.set(first.slice(0, i));
      if (i < first.length) {
        const id = setTimeout(typeStep, 180 + Math.floor(Math.random() * 100));
        this.titleTypingTimeouts.push(id);
      }
    };
    const startId = setTimeout(typeStep, 80);
    this.titleTypingTimeouts.push(startId);
  }

  private setHeroTitleInstant(fullTitle: string): void {
    this.clearTitleTyping();
    const t = (fullTitle || '').trim();
    const match = t.match(/^(\S+)([\s\S]*)$/);
    const first = match?.[1] ?? '';
    const rest = match?.[2] ?? '';
    this.titleFirstWordTarget.set(first);
    this.typedFirstWord.set(first);
    this.titleRest.set(first ? rest : t);
  }

  private clearTitleTyping(): void {
    this.titleTypingTimeouts.forEach((id) => clearTimeout(id));
    this.titleTypingTimeouts = [];
  }

  private clearBannerTransitionTimeouts(): void {
    this.bannerTransitionTimeouts.forEach((id) => clearTimeout(id));
    this.bannerTransitionTimeouts = [];
  }
}

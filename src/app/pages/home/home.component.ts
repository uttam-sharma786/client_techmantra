

import { ChangeDetectionStrategy, Component, NgZone, OnInit, inject, signal, computed, AfterViewInit, OnDestroy, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeroBannerComponent, LeadFormComponent, CollaborationModelsSectionComponent, FeatureCardsSectionComponent, LeadershipSectionComponent } from '../../shared/components';
import {
  SectionHeaderComponent,
  UI,
} from '../../shared/ui';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { BrandingService } from '../../core/services/branding.service';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { PageItem, ServiceCategory, Testimonial, FAQ } from '../../core/models';
import { API_CONFIG, SEO_CONFIG, NAV_ICONS, LEAD_POPUP_CONFIG, CATEGORY_SLUGS } from '../../core/constants';
import { hasLeadPopupSessionSeen, markLeadPopupSessionSeen, scheduleAutoLeadPopup } from '../../core/utils/lead-popup-auto.util';
import { alignPublicCoursesOnly } from '../../core/utils/catalog-scope.util';
import { normalizeTestimonials } from '../../core/utils/testimonial.util';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    HeroBannerComponent,
    LeadFormComponent,
    CollaborationModelsSectionComponent,
    FeatureCardsSectionComponent,
    LeadershipSectionComponent,
    SectionHeaderComponent,
  ],
  templateUrl: './home.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {
  private seoService = inject(SeoService);
  readonly api = inject(ApiService);
  readonly branding = inject(BrandingService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private readonly ngZone = inject(NgZone);
  private subscriptions = new Subscription();

  readonly ui = UI;

  /** Scroll journey rail (dots): tracks which home section is most visible */
  readonly journeyStepCount = signal(0);
  readonly activeJourneyStep = signal(0);
  readonly journeyIndices = computed(() =>
    Array.from({ length: this.journeyStepCount() }, (_, i) => i)
  );

  toggleFaq(id: string | undefined): void {
    if (!id) return;
    this.openFaqId.update((current) => (current === id ? null : id));
  }

  // Cleanup refs
  private testimonialInterval: ReturnType<typeof setInterval> | null = null;
  private scrollObserver: IntersectionObserver | null = null;
  private journeyObserver: IntersectionObserver | null = null;
  private readonly journeyRatios = new Map<Element, number>();
  private leadPopupAutoCancel: (() => void) | null = null;
  private homeRevealRafIds: number[] = [];
  private destroyed = false;

  // Lead form state
  showLeadForm = signal(false);
  selectedCourseTitle = signal('');
  selectedCourseSlug = signal('');

  openLeadForm(courseTitle?: string, courseSlug?: string) {
    this.leadPopupAutoCancel?.();
    this.leadPopupAutoCancel = null;
    markLeadPopupSessionSeen();
    this.selectedCourseTitle.set(courseTitle || '');
    this.selectedCourseSlug.set(courseSlug || '');
    this.showLeadForm.set(true);
  }

  // Streams + courses (catalog tabs / mega data — no CMS categories or pages)
  serviceCategories = signal<ServiceCategory[]>([]);

  faqs = signal<FAQ[]>([]);
  openFaqId = signal<string | null>(null);

  // Team members for Leadership section (migrated from About page)
  readonly categorySlugs = CATEGORY_SLUGS;

  // Hero Banner config — passed to HeroBannerComponent
  // Testimonials - Now loaded from API
  testimonials = signal<Testimonial[]>([]);
  currentTestimonialIndex = signal(0);
  partners = signal<PageItem[]>([]);
  /** CMS `tech-stack` pages — home hero logo strip, sorted by `order`. */
  techStack = signal<PageItem[]>([]);
  /** Hero logo strip items: tech-stack icons first, then partner logos (deduped downstream). */
  readonly logoMarqueeItems = computed(() => [...this.techStack(), ...this.partners()]);
  readonly testimonialStars = [1, 2, 3, 4, 5] as const;
  readonly visibleTestimonialsPreview = computed(() => this.getVisibleTestimonials(3));

  /** Stagger delay for scroll-reveal card grids */
  staggerDelay(index: number): string {
    return `${70 + index * 65}ms`;
  }

  ngOnInit() {
    this.destroyed = false;
    this.seoService.updateMeta({
      title: SEO_CONFIG.PAGES.HOME.TITLE,
      description: SEO_CONFIG.PAGES.HOME.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.HOME.KEYWORDS
    });

    this.seoService.setWebPageSchema({
      name: SEO_CONFIG.PAGES.HOME.TITLE,
      description: SEO_CONFIG.PAGES.HOME.DESCRIPTION,
      url: this.seoService.getSiteUrl(),
      type: 'WebPage',
      speakable: true,
    });

    // Organization + WebSite JSON-LD: applied globally on each navigation from branding API
    this.seoService.setBreadcrumbSchema([]);

    // Event schema for new batch announcement (rich result in SERPs)
    const site = this.branding.siteName();
    this.seoService.setEventSchema({
      name: `New Batch — AI, Full Stack, VFX & CAD Programs at ${site}`,
      description:
        `Enroll in upcoming batches at ${site}: AI & ML, full stack and web development, VFX & animation, CAD and engineering design — with mentorship and placement guidance.`,
      startDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      url: '/registration',
      eventAttendanceMode: 'mixed',
      offers: {
        price: '0',
        availability: 'https://schema.org/InStock'
      }
    });

    // Load all home data in background
    this.loadAllHomeData();
  }


  /**
   * Consolidated data loading - fetch all necessary data in one go to prevent duplicate API calls
   */
  loadAllHomeData() {
    // Heavy sections: catalog/testimonials/faqs
    this.subscriptions.add(
      forkJoin({
        testimonials: this.api.getCachedTestimonials({ limit: API_CONFIG.HOME_TESTIMONIALS_LIMIT }).pipe(
          catchError(() => of([]))
        ),
        publicCatalog: this.api.getPublicCatalogData().pipe(
          catchError(() => of({ streams: [], courses: [] as PageItem[] }))
        ),
        partners: this.api.getPagesByCategorySlug(CATEGORY_SLUGS.PARTNERS, {
          limit: 100,
          status: 'published',
          sort: 'newest',
        }),
        techStack: this.api.getPagesByCategorySlug(CATEGORY_SLUGS.TECH_STACK, {
          limit: 50,
          status: 'published',
          sort: 'oldest',
        }),
        faqs: this.api.getAllActiveFaqs().pipe(catchError(() => of([] as FAQ[]))),
      }).subscribe({
        next: ({ testimonials, publicCatalog, partners, techStack, faqs }) => {
          this.processStreamsAndCourses(publicCatalog.courses, publicCatalog.streams);
          this.partners.set(partners || []);
          this.techStack.set(
            [...(techStack || [])].sort(
              (a, b) => (Number((a as { order?: number }).order) || 0) - (Number((b as { order?: number }).order) || 0)
            )
          );

          // Process testimonials (exclude success-story entries client-side)
          this.processTestimonials(testimonials.filter((t: any) => t.type !== 'success-story'));

          const homeFaqs = (Array.isArray(faqs) ? faqs : []).slice(0, API_CONFIG.HOME_FAQS_LIMIT);
          this.faqs.set(homeFaqs);
          if (homeFaqs.length) {
            this.seoService.setFAQSchema(
              homeFaqs.map((faq) => ({ question: faq.question, answer: faq.answer }))
            );
          }

          // Set dynamic SEO schemas based on loaded data
          const courseItems = this.serviceCategories().flatMap(cat =>
            cat.services.map(s => ({
              name: s.name,
              url: `/courses/${s.slug}`,
              image: s.image,
              description: s.description
            }))
          );
          const site = this.branding.siteName();
          if (courseItems.length > 0) {
            this.seoService.setItemListSchema({
              name: `Popular Courses at ${site}`,
              description: 'Top-rated professional CAD, Design & IT training courses',
              items: courseItems
            });
          }

          // HowTo schema for enrollment process
          this.seoService.setHowToSchema({
            name: `How to Enroll at ${site}`,
            description: `Step-by-step guide to enroll in professional CAD training courses at ${site}.`,
            steps: [
              { name: 'Explore Courses', text: 'Browse our comprehensive list of CAD, Design, and IT courses to find the right program for you.' },
              { name: 'Attend Free Demo', text: 'Sign up for a free demo class to experience our teaching methodology and course quality.' },
              { name: 'Register Online', text: 'Complete the online registration form with your details and preferred course.' },
              { name: 'Start Learning', text: 'Begin your professional training journey with industry-expert instructors.' }
            ]
          });

          // *@if* blocks (e.g. Featured Courses) mount after this load; re-wire journey observers.
          this.scheduleHomeRevealRefresh();
          this.startTestimonialRotation();
        },
        error: (error) => {
          this.processStreamsAndCourses([], []);
          this.partners.set([]);
          this.techStack.set([]);
          this.processTestimonials([]);
          this.faqs.set([]);
          this.scheduleHomeRevealRefresh();
          this.startTestimonialRotation();
        }
      })
    );
  }

  /**
   * After async *@if* sections paint, re-wire observers (see wireHomeScrollStackObservers).
   */
  private scheduleHomeRevealRefresh(): void {
    if (!this.isBrowser) return;
    const firstId = requestAnimationFrame(() => {
      this.homeRevealRafIds = this.homeRevealRafIds.filter((id) => id !== firstId);
      if (this.destroyed) return;
      const secondId = requestAnimationFrame(() => {
        this.homeRevealRafIds = this.homeRevealRafIds.filter((id) => id !== secondId);
        if (!this.destroyed) {
          this.wireHomeScrollStackObservers();
        }
      });
      this.homeRevealRafIds.push(secondId);
    });
    this.homeRevealRafIds.push(firstId);
  }

  private clearHomeRevealRafs() {
    this.homeRevealRafIds.forEach((id) => cancelAnimationFrame(id));
    this.homeRevealRafIds = [];
  }

  /**
   * Group public courses under streams (sorted by stream `order`, courses by title).
   */
  private processStreamsAndCourses(
    catalogCourses: PageItem[] | undefined,
    streams: { _id?: string; id?: string; name?: string; code?: string; order?: number; description?: string }[]
  ) {
    const coursesAligned = alignPublicCoursesOnly(catalogCourses || [], environment.publicInstituteId);
    const streamsSorted = [...(streams || [])].sort(
      (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
    );
    const grouped: ServiceCategory[] = [];

    for (const st of streamsSorted) {
      const sid = String(st._id ?? st.id ?? '');
      if (!sid) continue;
      const streamCourses = coursesAligned
        .filter(
          c =>
            String(this.api.extractId((c as { streamId?: string | { _id?: string } }).streamId) || '') === sid
        )
        .sort((a, b) =>
          (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' })
        );

      if (!streamCourses.length) continue;

      grouped.push({
        id: sid,
        name: st.name || 'Programs',
        icon: NAV_ICONS.COURSES,
        description:
          (typeof st.description === 'string' && st.description) ||
          `Explore our ${st.name || 'professional'} programs`,
        color: 'text-gold-600',
        services: streamCourses.map(page => ({
          id: page._id || '',
          name: page.title,
          description: page.shortDesc || page.subtitle || '',
          icon: '',
          slug: page.slug,
          features: page.features || [],
          duration: page.duration || '',
          image: this.api.getPageImageUrl(page),
        })),
      });
    }

    if (grouped.length > 0) {
      this.serviceCategories.set(grouped);
      return;
    }

    // Resilient fallback: if stream matching fails for any reason, still render courses.
    const fallback = coursesAligned
      .sort((a, b) =>
        (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' })
      )
      .map(page => ({
        id: page._id || '',
        name: page.title,
        description: page.shortDesc || page.subtitle || '',
        icon: '',
        slug: page.slug,
        features: page.features || [],
        duration: page.duration || '',
        image: this.api.getPageImageUrl(page),
      }));

    this.serviceCategories.set(
      fallback.length
        ? [
          {
            id: 'programs',
            name: 'Programs',
            icon: NAV_ICONS.COURSES,
            description: 'Explore our professional programs',
            color: 'text-gold-600',
            services: fallback,
          },
        ]
        : []
    );
  }

  /**
   * Process testimonials data
   */
  private processTestimonials(testimonialData: any[]) {
    // Shared field-alias normalization (name/clientName/content/testimonialText)
    this.testimonials.set(normalizeTestimonials(testimonialData.slice(0, 6)));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.subscriptions.unsubscribe();

    // Clear testimonial rotation interval
    if (this.testimonialInterval) {
      clearInterval(this.testimonialInterval);
      this.testimonialInterval = null;
    }
    this.clearHomeRevealRafs();

    // Disconnect scroll observer
    if (this.scrollObserver) {
      this.scrollObserver.disconnect();
      this.scrollObserver = null;
    }

    if (this.journeyObserver) {
      this.journeyObserver.disconnect();
      this.journeyObserver = null;
    }

    this.leadPopupAutoCancel?.();
    this.leadPopupAutoCancel = null;
  }

  ngAfterViewInit() {
    this.wireHomeScrollStackObservers();
    this.scheduleHomeRevealRefresh();

    this.leadPopupAutoCancel = scheduleAutoLeadPopup({
      isBrowser: this.isBrowser,
      delayMs: LEAD_POPUP_CONFIG.AUTO_OPEN_DELAY_MS,
      shouldSkip: () => hasLeadPopupSessionSeen(),
      onFire: () => this.openLeadForm(),
    });
  }

  scrollToJourneyStep(index: number): void {
    if (!this.isBrowser) return;
    const el = document.querySelector(`[data-journey-index="${index}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /**
   * Single wiring pass: scroll reveal + journey rail share one section query.
   * Immediately reveals sections already in view (avoids hidden-until-scroll stalls).
   */
  private wireHomeScrollStackObservers(): void {
    if (!this.isBrowser || !('IntersectionObserver' in window)) {
      return;
    }

    this.scrollObserver?.disconnect();
    this.journeyObserver?.disconnect();
    this.journeyRatios.clear();

    const sections = document.querySelectorAll('[data-home-scroll-stack] section.home-reveal');
    this.journeyStepCount.set(sections.length);

    this.scrollObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            this.markSectionRevealed(entry.target);
            this.scrollObserver?.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.06, rootMargin: '0px 0px -5% 0px' }
    );

    this.journeyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          this.journeyRatios.set(e.target, e.isIntersecting ? e.intersectionRatio : 0);
        });
        let bestIdx = -1;
        let bestR = -1;
        this.journeyRatios.forEach((r, el) => {
          if (r > bestR) {
            bestR = r;
            const i = Number((el as HTMLElement).getAttribute('data-journey-index') ?? -1);
            if (i >= 0) bestIdx = i;
          }
        });
        if (bestIdx >= 0 && bestR > 0) {
          this.activeJourneyStep.set(bestIdx);
        }
      },
      {
        threshold: [0, 0.08, 0.15, 0.25, 0.4, 0.55, 0.75, 1],
        rootMargin: '-12% 0px -18% 0px',
      }
    );

    sections.forEach((el, i) => {
      const h = el as HTMLElement;
      h.setAttribute('data-journey-index', String(i));
      this.revealIfAlreadyInViewport(el);
      if (!h.hasAttribute('data-revealed')) {
        this.scrollObserver!.observe(el);
      }
      this.journeyObserver!.observe(el);
    });
  }

  private markSectionRevealed(el: Element): void {
    (el as HTMLElement).setAttribute('data-revealed', '');
  }

  /** Approximates IO “intersecting” so above-the-fold sections are not stuck at opacity 0. */
  private revealIfAlreadyInViewport(el: Element): void {
    const r = el.getBoundingClientRect();
    const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
    if (vh <= 0 || vw <= 0) return;
    const margin = vh * 0.06;
    const visible = r.bottom > margin && r.top < vh - margin && r.right > 0 && r.left < vw;
    if (visible) {
      this.markSectionRevealed(el);
    }
  }

  /**
   * Get visible testimonials based on count
   */
  getVisibleTestimonials(count: number) {
    const testimonials = this.testimonials();
    if (!testimonials || testimonials.length === 0) return [];

    const startIndex = this.currentTestimonialIndex();
    const result = [];
    const safeCount = Math.min(count, testimonials.length);

    for (let i = 0; i < safeCount; i++) {
      const index = (startIndex + i) % testimonials.length;
      if (testimonials[index]) {
        result.push(testimonials[index]);
      }
    }

    return result;
  }

  /**
   * Navigate to specific testimonial
   */
  goToTestimonial(index: number) {
    this.currentTestimonialIndex.set(index);
  }

  /**
   * Navigate to previous testimonial
   */
  prevTestimonial() {
    const testimonials = this.testimonials();
    if (!testimonials || testimonials.length === 0) return;
    const newIndex = this.currentTestimonialIndex() - 1;
    this.currentTestimonialIndex.set(newIndex < 0 ? testimonials.length - 1 : newIndex);
  }

  /**
   * Navigate to next testimonial
   */
  nextTestimonial() {
    const testimonials = this.testimonials();
    if (!testimonials || testimonials.length === 0) return;
    const newIndex = this.currentTestimonialIndex() + 1;
    this.currentTestimonialIndex.set(newIndex >= testimonials.length ? 0 : newIndex);
  }

  startTestimonialRotation() {
    if (this.testimonialInterval) {
      clearInterval(this.testimonialInterval);
      this.testimonialInterval = null;
    }
    if (this.testimonials().length < 2) {
      return;
    }
    this.ngZone.runOutsideAngular(() => {
      this.testimonialInterval = setInterval(() => {
        this.ngZone.run(() => this.nextTestimonial());
      }, 5000);
    });
  }

}

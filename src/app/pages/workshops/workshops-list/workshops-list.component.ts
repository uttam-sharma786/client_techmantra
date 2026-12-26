import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed, PLATFORM_ID, NgZone, ChangeDetectorRef } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription, of, forkJoin } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { SeoService } from '../../../core/services/seo.service';
import { ApiService } from '../../../core/services/api.service';
import { PageItem, Category } from '../../../core/models';
import { API_CONFIG, CATEGORY_SLUGS, PAGINATION_CONFIG, PaginationInfo, SEO_CONFIG } from '../../../core/constants';
import { HeroBannerComponent, LeadFormComponent } from '../../../shared/components';
import { scrollToTop } from '../../../core/utils/scroll.util';
import {
  formatWorkshopDateRange,
  formatWorkshopTime,
  getWorkshopMeta,
  getWorkshopSlug,
  isWorkshopRegistrationOpen,
  getNextUpcomingWorkshop,
  getUpcomingWorkshopsList,
  calculateWorkshopCountdown,
  WorkshopCountdown,
  isWorkshopPageItem,
} from '../../../core/utils/workshop.util';

@Component({
  selector: 'app-workshops-list',
  standalone: true,
  imports: [CommonModule, RouterLink, LeadFormComponent, HeroBannerComponent],
  templateUrl: './workshops-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopsListComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  readonly api = inject(ApiService);
  private ngZone = inject(NgZone);
  private platformId = inject(PLATFORM_ID);
  private cdr = inject(ChangeDetectorRef);
  private isBrowser = isPlatformBrowser(this.platformId);
  private subscriptions = new Subscription();
  private countdownTimer: any = null;

  showLeadForm = signal(false);

  upcomingWorkshops = signal<PageItem[]>([]);
  currentUpcomingIndex = signal(0);
  upcomingWorkshop = signal<PageItem | null>(null);
  countdown = signal<WorkshopCountdown | null>(null);

  selectedTitle = signal('');
  selectedSlug = signal('');
  selectedId = signal('');
  selectedVenue = signal('');
  selectedDateRange = signal('');
  selectedMode = signal('');
  selectedFee = signal('');
  selectedTrainer = signal('');

  loading = signal(true);
  errorMessage = signal('');
  workshops = signal<PageItem[]>([]);
  categoriesData = signal<Category[]>([]);
  /** CMS `workshop` category description — drives the CTA paragraph. */
  readonly workshopCategoryDesc = computed(() => {
    const c = (this.categoriesData() || []).find((cat) => {
      const s = String(cat.slug || '').trim().toLowerCase();
      const n = String(cat.name || '').trim().toLowerCase();
      return s === 'workshop' || s === 'workshops' || n === 'workshop' || n === 'workshops';
    }) as unknown as Record<string, unknown> | undefined;
    return String(c?.['shortDescription'] || c?.['shortDesc'] || c?.['description'] || c?.['desc'] || '').trim();
  });
  currentPage = signal(1);
  itemsPerPage = signal(API_CONFIG.WORKSHOPS_PER_PAGE);

  categoryMap = computed(() => this.api.createCategoryMap(this.categoriesData()));

  paginatedWorkshops = computed(() =>
    this.api.paginateArray(this.workshops(), this.currentPage(), this.itemsPerPage()),
  );

  paginationInfo = computed<PaginationInfo>(() =>
    this.api.calculatePaginationInfo(
      this.workshops().length,
      this.currentPage(),
      this.itemsPerPage(),
    ),
  );

  resultRange = computed(() => {
    const total = this.workshops().length;
    if (!total) return null;
    const per = this.itemsPerPage();
    const page = this.currentPage();
    const start = (page - 1) * per + 1;
    const end = Math.min(page * per, total);
    return { start, end, total };
  });

  ngOnInit(): void {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.WORKSHOPS.TITLE,
      description: SEO_CONFIG.PAGES.WORKSHOPS.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.WORKSHOPS.KEYWORDS,
      url: '/workshops',
      breadcrumbs: [{ name: 'Workshops' }],
      speakable: true,
    });
    this.loadData();
  }

  ngOnDestroy(): void {
    this.stopCountdownTimer();
    this.subscriptions.unsubscribe();
  }

  private startCountdownTimer(): void {
    if (!this.isBrowser) return;
    this.stopCountdownTimer();

    this.updateUpcomingAndCountdown();

    this.ngZone.runOutsideAngular(() => {
      this.countdownTimer = setInterval(() => {
        this.ngZone.run(() => {
          this.updateUpcomingAndCountdown();
        });
      }, 1000);
    });
  }

  private stopCountdownTimer(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  private updateUpcomingAndCountdown(): void {
    const list = this.workshops();
    if (!list || !list.length) {
      this.upcomingWorkshops.set([]);
      this.upcomingWorkshop.set(null);
      this.countdown.set(null);
      return;
    }

    const upcomingList = getUpcomingWorkshopsList(list);
    this.upcomingWorkshops.set(upcomingList);

    if (upcomingList.length > 0) {
      const idx = this.currentUpcomingIndex() % upcomingList.length;
      const current = upcomingList[idx];
      this.upcomingWorkshop.set(current);
      const meta = getWorkshopMeta(current);
      const cd = calculateWorkshopCountdown(meta.startAt);
      this.countdown.set(cd);

      // If this upcoming workshop expired/started, recalculate
      if (cd.isExpired) {
        const refreshedList = getUpcomingWorkshopsList(list);
        this.upcomingWorkshops.set(refreshedList);
        if (refreshedList.length > 0) {
          const nextIdx = this.currentUpcomingIndex() % refreshedList.length;
          const nextItem = refreshedList[nextIdx];
          this.upcomingWorkshop.set(nextItem);
          this.countdown.set(calculateWorkshopCountdown(getWorkshopMeta(nextItem).startAt));
        } else {
          this.upcomingWorkshop.set(null);
          this.countdown.set(null);
        }
      }
    } else {
      this.upcomingWorkshop.set(null);
      this.countdown.set(null);
    }
  }

  openLeadForm(w?: PageItem, event?: Event): void {
    const target = w || this.upcomingWorkshop() || undefined;
    this.openApply(target, event);
  }

  openApply(w?: PageItem, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const m = w ? this.meta(w) : null;
    this.selectedTitle.set(w?.title || '');
    this.selectedSlug.set(w?.slug || '');
    this.selectedId.set(w?._id || '');
    this.selectedVenue.set(m?.venue || '');
    this.selectedDateRange.set(w ? this.dateRange(w) : '');
    this.selectedMode.set(m?.mode || '');
    this.selectedFee.set(m?.displayFee || m?.fee || '');
    this.selectedTrainer.set(m?.trainer || '');
    this.showLeadForm.set(true);
  }

  getWorkshopSlug = getWorkshopSlug;

  meta(w: PageItem) {
    return getWorkshopMeta(w);
  }

  dateRange(w: PageItem): string {
    return formatWorkshopDateRange(getWorkshopMeta(w));
  }

  timeString(w: PageItem): string {
    return formatWorkshopTime(getWorkshopMeta(w));
  }

  feeString(w: PageItem): string {
    const m = getWorkshopMeta(w);
    const val = String(m.displayFee || m.fee || '').trim();
    if (!val) return 'Free';
    if (val.startsWith('₹') || val.toLowerCase().includes('free')) return val;
    return `₹${val}`;
  }

  canApply(w: PageItem): boolean {
    return isWorkshopRegistrationOpen(getWorkshopMeta(w));
  }

  loadData(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.subscriptions.add(
      forkJoin({
        categories: this.api.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }).pipe(
          catchError(() => of([] as Category[])),
        ),
        pages: this.api.getCachedPublicBucketPages().pipe(
          catchError(() => of([] as PageItem[])),
        ),
      }).subscribe({
        next: ({ categories, pages }) => {
          this.categoriesData.set(categories || []);

          // Filter strictly for workshop category pages
          const workshopPages = (pages || []).filter((p) => isWorkshopPageItem(p, categories));

          const unique = workshopPages.filter(
            (w, index, self) =>
              index === self.findIndex((x) =>
                String(x._id || (x as any).id || x.slug).toLowerCase() ===
                String(w._id || (w as any).id || w.slug).toLowerCase()
              )
          );

          this.workshops.set(unique);
          this.startCountdownTimer();
          this.loading.set(false);

          if (unique.length > 0) {
            this.seoService.setItemListSchema({
              name: SEO_CONFIG.PAGES.WORKSHOPS.TITLE,
              description: SEO_CONFIG.PAGES.WORKSHOPS.DESCRIPTION,
              items: unique.map((w) => ({
                name: w.title,
                url: `/workshops/${w.slug}`,
                image: this.api.getPageImageUrl(w) || undefined,
                description: w.shortDesc || this.api.getPageExcerpt(w),
              })),
            });
          }
        },
        error: () => {
          this.errorMessage.set('Failed to load workshops');
          this.workshops.set([]);
          this.loading.set(false);
        },
      })
    );
  }

  previousPage(): void {
    if (this.paginationInfo().hasPreviousPage) this.currentPage.update((p) => p - 1);
  }

  nextPage(): void {
    if (this.paginationInfo().hasNextPage) this.currentPage.update((p) => p + 1);
  }

  goToPage(page: number): void {
    const max = this.paginationInfo().totalPages || 1;
    this.currentPage.set(Math.min(Math.max(1, page), max));
    if (typeof window !== 'undefined') {
      scrollToTop();
    }
  }

  getPageNumbers(): number[] {
    return this.api.generatePageNumbers(
      this.currentPage(),
      this.paginationInfo().totalPages || 1,
      PAGINATION_CONFIG.MAX_VISIBLE_PAGES,
    );
  }

  onCardImageError(event: Event): void {
    (event.target as HTMLImageElement).remove();
  }
}

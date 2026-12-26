import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ApiService } from '../../../core/services/api.service';
import { SeoService } from '../../../core/services/seo.service';
import { PageItem, Category } from '../../../core/models';
import { API_CONFIG, SEO_CONFIG } from '../../../core/constants';
import { LeadFormComponent } from '../../../shared/components';
import { BrandingService } from '../../../core/services/branding.service';
import {
  formatWorkshopDateRange,
  formatWorkshopTime,
  calculateWorkshopCountdown,
  getWorkshopMeta,
  getWorkshopSlug,
  isWorkshopRegistrationOpen,
  isWorkshopPageItem,
} from '../../../core/utils/workshop.util';
import { matchesPageSegment, slugify } from '../../../core/utils/slug.util';

@Component({
  selector: 'app-workshop-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, LeadFormComponent],
  templateUrl: './workshop-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDetailComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private seoService = inject(SeoService);
  readonly api = inject(ApiService);
  readonly branding = inject(BrandingService);
  private subscriptions = new Subscription();
  private activeLoadSubscription: Subscription | null = null;

  workshop = signal<PageItem | null>(null);
  relatedWorkshops = signal<PageItem[]>([]);
  categoriesData = signal<Category[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  showLeadForm = signal(false);

  categoryMap = computed(() => this.api.createCategoryMap(this.categoriesData()));

  getWorkshopSlug = getWorkshopSlug;
  meta = () => getWorkshopMeta(this.workshop());
  dateRange = () => formatWorkshopDateRange(this.meta());
  timeString = () => formatWorkshopTime(this.meta());
  canApply = () => isWorkshopRegistrationOpen(this.meta());
  countdown = () => calculateWorkshopCountdown(this.meta().startAt);

  feeString = () => {
    const m = this.meta();
    const val = String(m.displayFee || m.fee || '').trim();
    if (!val) return 'Free';
    if (val.startsWith('₹') || val.toLowerCase().includes('free')) return val;
    return `₹${val}`;
  };

  ngOnInit(): void {
    this.subscriptions.add(
      this.route.params.subscribe((params) => {
        const slug = params['slug'];
        if (slug) this.loadWorkshop(slug);
        else {
          this.error.set('Workshop not found');
          this.loading.set(false);
        }
      }),
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  openApply(): void {
    this.showLeadForm.set(true);
  }

  private loadWorkshop(slug: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.activeLoadSubscription?.unsubscribe();
    const loadSubscription = new Subscription();
    this.activeLoadSubscription = loadSubscription;
    this.subscriptions.add(loadSubscription);

    loadSubscription.add(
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
          const segment = slugify(decodeURIComponent(String(slug || '')));

          // Match by normalized slug, title, or _id — single source in slug.util
          const found = (pages || []).find((p) => matchesPageSegment(p, segment));

          if (found && isWorkshopPageItem(found, categories)) {
            this.workshop.set(found);
            this.updateSeo(found);

            // Related workshops (other workshops in the list)
            const others = (pages || [])
              .filter((p) => isWorkshopPageItem(p, categories) && String(p._id || p.slug) !== String(found._id || found.slug))
              .slice(0, 4);
            this.relatedWorkshops.set(others);
            this.loading.set(false);
          } else {
            // Fallback: try single page endpoint
            this.fetchSinglePageFallback(slug, categories, loadSubscription);
          }
        },
        error: () => this.fetchSinglePageFallback(slug, [], loadSubscription),
      }),
    );
  }

  private fetchSinglePageFallback(slug: string, categories: Category[], loadSubscription: Subscription): void {
    loadSubscription.add(
      this.api.getCachedPageBySlug<PageItem>(slug).subscribe({
        next: (data) => {
          if (data && isWorkshopPageItem(data, categories)) {
            this.workshop.set(data);
            this.updateSeo(data);
            this.loading.set(false);
          } else {
            this.error.set('Workshop not found');
            this.loading.set(false);
          }
        },
        error: () => {
          this.error.set('Workshop not found');
          this.loading.set(false);
        },
      }),
    );
  }

  private updateSeo(data: PageItem): void {
    const meta = getWorkshopMeta(data);
    const description = this.api.getPageShortDesc(data) || this.api.getPageExcerpt(data);

    this.seoService.setupEntityPage(data, {
      url: `/workshops/${data.slug}`,
      parent: { name: 'Workshops', url: '/workshops' },
      fallbackKeywords: SEO_CONFIG.PAGES.WORKSHOPS.KEYWORDS,
    });

    if (meta.startAt) {
      const mode = String(meta.mode || '').toLowerCase();
      this.seoService.setEventSchema({
        name: data.title,
        description,
        startDate: meta.startAt,
        endDate: meta.endAt,
        location: meta.venue,
        url: `/workshops/${data.slug}`,
        image: this.api.getPageImageUrl(data) || undefined,
        eventAttendanceMode:
          mode === 'online' ? 'online' : mode === 'hybrid' || mode === 'mixed' ? 'mixed' : 'offline',
        offers:
          meta.displayFee || meta.fee
            ? {
                price: meta.displayFee || meta.fee,
                availability: isWorkshopRegistrationOpen(meta)
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/SoldOut',
              }
            : undefined,
      });
    }
  }
}

import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/services/api.service';
import { SeoService } from '../../core/services/seo.service';
import { PageItem } from '../../core/models';
import { CATEGORY_SLUGS, API_CONFIG } from '../../core/constants';
import { isMongoId, matchesPageSegment, pageUrlSegment } from '../../core/utils/slug.util';
import { LeadFormComponent } from '../../shared/components';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-industry-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, LeadFormComponent],
  templateUrl: './industry-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IndustryDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);
  readonly api = inject(ApiService);
  readonly ui = UI;

  private subscriptions = new Subscription();
  private activeLoadSubscription: Subscription | null = null;

  industry = signal<PageItem | null>(null);
  relatedIndustries = signal<PageItem[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);

  showLeadForm = signal(false);
  selectedTitle = signal('');

  readonly richContent = computed<SafeHtml>(() => {
    const item = this.industry();
    if (!item) return '';
    const raw = item.content || item.desc || item.shortDesc || '';
    return this.api.getSafeHtml(raw);
  });

  ngOnInit(): void {
    this.subscriptions.add(
      this.route.params.subscribe((params) => {
        const slug = params['slug'] || params['id'];
        if (slug) {
          this.loadIndustry(slug);
        } else {
          this.error.set('Industry identifier is missing');
          this.loading.set(false);
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  /**
   * Resolve by slugified slug/title within the industry category.
   * A raw Mongo `_id` (legacy link shape) still resolves via the API fallback.
   */
  loadIndustry(segment: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.activeLoadSubscription?.unsubscribe();

    const source$ = isMongoId(segment)
      ? this.api.getCachedPageByIdOrSlug<PageItem>(segment)
      : this.api
          .getPagesByCategorySlug(CATEGORY_SLUGS.INDUSTRY, {
            limit: API_CONFIG.HEADER_MENU_LIMIT,
            status: 'published',
            live: true,
          })
          .pipe(
            map((items) => (items || []).find((it) => matchesPageSegment(it, segment)) || null),
            switchMap((match) =>
              match ? of(match) : this.api.getCachedPageByIdOrSlug<PageItem>(segment)
            )
          );

    this.activeLoadSubscription = source$.subscribe({
      next: (item) => {
        if (item) {
          this.industry.set(item);
          this.selectedTitle.set(item.title || 'Industry Collaboration');

          const canonical = pageUrlSegment(item) || segment;

          this.seoService.setupPage({
            title: `${item.title} — Industry Collaboration`,
            description: item.shortDesc || item.desc || 'Partnering with industry leaders for workforce training, recruitment, and project services.',
            image: this.api.getPageImageUrl(item) || undefined,
            url: `/industry/${canonical}`,
            breadcrumbs: [
              { name: 'Home', url: '/' },
              { name: 'Industry', url: '/#industry' },
              { name: item.title },
            ],
            speakable: true,
          });

          // Canonicalize the URL — replace legacy `_id`/un-normalized segments.
          if (canonical !== segment) {
            this.router.navigate(['/industry', canonical], { replaceUrl: true });
          }

          this.loadRelatedIndustries(item);
          this.loading.set(false);
        } else {
          this.loading.set(false);
          this.error.set('Industry details not found');
        }
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Failed to load industry collaboration details');
      },
    });

    this.subscriptions.add(this.activeLoadSubscription);
  }

  private loadRelatedIndustries(current: PageItem): void {
    this.subscriptions.add(
      this.api
        .getPagesByCategorySlug(CATEGORY_SLUGS.INDUSTRY, {
          limit: 6,
          status: 'published',
          live: true,
        })
        .subscribe({
          next: (items) => {
            const currentId = String(current._id || '');
            const filtered = (items || []).filter((it) => String(it._id || '') !== currentId);
            this.relatedIndustries.set(filtered.slice(0, 3));
          },
        })
    );
  }

  openLeadForm(topic?: string): void {
    const title = this.industry()?.title || 'Industry Collaboration';
    this.selectedTitle.set(topic ? `${title} — ${topic}` : title);
    this.showLeadForm.set(true);
  }

  getItemImage(item: PageItem | null): string {
    return this.api.getPageImageUrl(item);
  }

  getItemSlug(item: PageItem): string {
    return pageUrlSegment(item);
  }
}

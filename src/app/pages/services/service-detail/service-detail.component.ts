
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { SeoService } from '../../../core/services/seo.service';
import { PageItem, Category } from '../../../core/models';
import { API_CONFIG, CATEGORY_SLUGS } from '../../../core/constants';
import { LeadFormComponent } from '../../../shared/components';
import { UI } from '../../../shared/ui';
import { BrandingService } from '../../../core/services/branding.service';
import { matchesPageSegment, slugify } from '../../../core/utils/slug.util';

@Component({
  selector: 'app-service-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, LeadFormComponent],
  templateUrl: './service-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceDetailComponent implements OnInit, OnDestroy {
  // Injected services
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private seoService = inject(SeoService);
  readonly api = inject(ApiService); // Expose for template
  readonly ui = UI;
  readonly branding = inject(BrandingService);
  private subscriptions = new Subscription();
  private activeLoadSubscription: Subscription | null = null;

  // Data signals
  service = signal<PageItem | null>(null);
  relatedServices = signal<PageItem[]>([]);
  subServices = signal<PageItem[]>([]);
  categoriesData = signal<Category[]>([]);
  
  // State signals
  loading = signal(true);
  error = signal<string | null>(null);

  // Lead form
  showLeadForm = signal(false);

  openLeadForm() {
    this.showLeadForm.set(true);
  }

  // Computed: Category map for O(1) lookups
  categoryMap = computed(() => this.api.createCategoryMap(this.categoriesData()));

  ngOnInit() {
    this.subscriptions.add(
      this.route.params.subscribe(params => {
        const slug = params['serviceSlug'] || params['slug'];
        if (slug) {
          this.loadService(slug);
        } else {
          this.error.set('Service not found');
          this.loading.set(false);
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  private loadService(slug: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.activeLoadSubscription?.unsubscribe();
    const loadSubscription = new Subscription();
    this.activeLoadSubscription = loadSubscription;
    this.subscriptions.add(loadSubscription);
    
    // Load categories first
    loadSubscription.add(
      this.api.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }).subscribe({
        next: (categories) => {
          this.categoriesData.set(categories);
          
          // Now load the service
          this.fetchService(slug, loadSubscription);
        },
        error: () => {
          this.fetchService(slug, loadSubscription);
        }
      })
    );
  }

  private fetchService(slug: string, loadSubscription: Subscription): void {
    loadSubscription.add(
      this.api.getCachedPageBySlug<PageItem>(slug).subscribe({
        next: (serviceData) => {
          if (serviceData) {
            this.service.set(serviceData);
            this.updateSEO(serviceData);
            this.loadRelatedAndSubServices(serviceData.catId, serviceData.slug, loadSubscription);
            this.loading.set(false);
          } else {
            this.loading.set(false);
            this.router.navigate(['/404'], { replaceUrl: true });
          }
        },
        error: () => {
          this.searchBySlug(slug, loadSubscription);
        },
      })
    );
  }

  private searchBySlug(slug: string, loadSubscription: Subscription): void {
    loadSubscription.add(
      this.api.getPagesByCategorySlug(CATEGORY_SLUGS.SERVICES).subscribe({
        next: (services) => {
          const segment = slugify(slug);
          const service = services.find((s) => matchesPageSegment(s, segment));
          
          if (service) {
            this.service.set(service);
            this.updateSEO(service);
            this.loadRelatedAndSubServices(service.catId, service.slug, loadSubscription);
          } else {
            this.loading.set(false);
            this.router.navigate(['/404'], { replaceUrl: true });
          }
        },
        error: () => {
          this.error.set('Failed to load service');
          this.loading.set(false);
        }
      })
    );
  }

  private updateSEO(service: PageItem): void {
    const cleanDesc = this.api.stripHtml(this.api.getPageShortDesc(service) || this.api.getPageContent(service) || '');

    // Full page SEO with breadcrumbs — shared entity fallback chain
    this.seoService.setupEntityPage(service, {
      url: `/services/${service.slug}`,
      parent: { name: 'Services', url: '/services' },
      truncateDescription: 160,
    });

    // Set Service schema
    this.seoService.setServiceSchema({
      name: service.title,
      description: cleanDesc,
      url: `/services/${service.slug}`,
      image: this.api.getPageImageUrl(service) || undefined,
      features: service.highlights || []
    });
  }

  /** One cached pages fetch for both related strip and full sibling list */
  private loadRelatedAndSubServices(
    catId: string | Category | undefined,
    excludeSlug: string,
    loadSubscription: Subscription = this.subscriptions
  ): void {
    if (!catId || !excludeSlug) return;
    const categoryId = typeof catId === 'object' ? catId._id : catId;
    if (!categoryId) return;

    loadSubscription.add(
      this.api.getSiblingLivePagesInCategory(categoryId, { slug: excludeSlug }).subscribe({
        next: (list) => {
          this.relatedServices.set(list.slice(0, 4));
          this.subServices.set(list);
        },
        error: () => {
          this.relatedServices.set([]);
          this.subServices.set([]);
        },
      })
    );
  }

}

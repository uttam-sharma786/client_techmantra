

import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, Subscription } from 'rxjs';
import { SeoService } from '../../../core/services/seo.service';
import { ApiService } from '../../../core/services/api.service';
import { PageItem, Category } from '../../../core/models';
import { API_CONFIG, CATEGORY_SLUGS, PAGINATION_CONFIG, PaginationInfo, SEO_CONFIG } from '../../../core/constants';
import { HeroBannerComponent, LeadFormComponent } from '../../../shared/components';

@Component({
  selector: 'app-services-list',
  standalone: true,
  imports: [CommonModule, RouterLink, LeadFormComponent, HeroBannerComponent],
  templateUrl: './services-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServicesListComponent implements OnInit, OnDestroy {
  // Inject dependencies
  private seoService = inject(SeoService);
  readonly api = inject(ApiService);
  private subscriptions = new Subscription();

  // Lead form state
  showLeadForm = signal(false);


  selectedServiceTitle = signal('');

  openLeadForm(service?: any) {
    this.selectedServiceTitle.set(service?.title || '');
    this.showLeadForm.set(true);
  }

  // State
  loading = signal(true);
  errorMessage = signal('');
  
  // Data signals
  services = signal<PageItem[]>([]);
  categoriesData = signal<Category[]>([]);
  
  // Pagination
  currentPage = signal(1);
  itemsPerPage = signal(PAGINATION_CONFIG.DEFAULT_PAGE_SIZE);

  // Computed: Category map for O(1) lookups
  categoryMap = computed(() => this.api.createCategoryMap(this.categoriesData()));

  paginatedServices = computed(() => {
    return this.api.paginateArray(
      this.services(),
      this.currentPage(),
      this.itemsPerPage()
    );
  });

  paginationInfo = computed<PaginationInfo>(() =>
    this.api.calculatePaginationInfo(
      this.services().length,
      this.currentPage(),
      this.itemsPerPage()
    )
  );

  ngOnInit() {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.SERVICES.TITLE,
      description: SEO_CONFIG.PAGES.SERVICES.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.SERVICES.KEYWORDS,
      breadcrumbs: [{ name: 'Services' }],
      speakable: true,
    });
    
    this.loadData();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  loadData() {
    this.loading.set(true);
    this.errorMessage.set('');

    this.subscriptions.add(
      forkJoin({
        categories: this.api.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }),
        pages: this.api.getPagesByCategorySlug(CATEGORY_SLUGS.SERVICES, { status: 'published', live: true }),
      }).subscribe({
        next: ({ categories, pages }) => {
          this.categoriesData.set(categories);

          if (!pages.length) {
            this.errorMessage.set('Services category not found');
            this.loading.set(false);
            return;
          }

          // Remove duplicates and mark featured
          const uniqueServices = pages.filter((service, index, self) =>
            index === self.findIndex((s) => s.title.toLowerCase() === service.title.toLowerCase())
          );

          const transformedServices = uniqueServices.map((page, index) => ({
            ...page,
            featured: index < 3
          }));

          this.services.set(transformedServices);
          this.loading.set(false);

          // Set ItemList schema for services
          if (transformedServices.length > 0) {
            const listName = 'Professional Design & Consultancy Services';
            const listDesc = 'Explore our professional design, engineering, and consultancy services.';
            this.seoService.setCollectionPageSchema({
              name: listName,
              description: listDesc,
              numberOfItems: transformedServices.length,
            });
            this.seoService.setItemListSchema({
              name: listName,
              description: listDesc,
              items: transformedServices.map(service => ({
                name: service.title,
                url: `/services/${service.slug}`,
                image: this.api.getPageImageUrl(service) || undefined,
                description: this.api.getPageExcerpt(service)
              }))
            });
          }
        },
        error: () => {
          this.errorMessage.set('Failed to load data');
          this.loading.set(false);
        }
      })
    );
  }

  previousPage() {
    if (this.paginationInfo().hasPreviousPage) {
      this.currentPage.set(this.currentPage() - 1);
    }
  }

  nextPage() {
    if (this.paginationInfo().hasNextPage) {
      this.currentPage.set(this.currentPage() + 1);
    }
  }

  goToPage(page: number) {
    const max = this.paginationInfo().totalPages || 1;
    const next = Math.min(Math.max(1, page), max);
    this.currentPage.set(next);
  }

  getPageNumbers(): number[] {
    return this.api.generatePageNumbers(
      this.currentPage(),
      this.paginationInfo().totalPages || 1,
      PAGINATION_CONFIG.MAX_VISIBLE_PAGES
    );
  }

  /** Drop broken thumbnails — no icon/text placeholder */
  onCardImageError(event: Event): void {
    (event.target as HTMLImageElement).remove();
  }
}

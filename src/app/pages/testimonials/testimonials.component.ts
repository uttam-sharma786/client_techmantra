

import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { BrandingService } from '../../core/services/branding.service';
import { Subscription } from 'rxjs';
import { API_CONFIG, STATUS, PAGINATION_CONFIG, SEO_CONFIG } from '../../core/constants';
import { Testimonial, PageItem } from '../../core/models';
import { normalizeTestimonials } from '../../core/utils/testimonial.util';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-testimonials',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './testimonials.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestimonialsComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  private apiService = inject(ApiService);
  readonly branding = inject(BrandingService);
  readonly ui = UI;
  private subscriptions = new Subscription();

  loading = signal(false);
  error = signal<string | null>(null);
  testimonials = signal<Testimonial[]>([]);
  filteredTestimonials = signal<Testimonial[]>([]);
  testimonialsPage = signal<PageItem | null>(null);
  
  currentPage = signal(1);
  itemsPerPage = signal(PAGINATION_CONFIG.DEFAULT_PAGE_SIZE);
  readonly paginationInfo = computed(() =>
    this.apiService.calculatePaginationInfo(
      this.filteredTestimonials().length,
      this.currentPage(),
      this.itemsPerPage()
    )
  );
  readonly pagedTestimonials = computed(() =>
    this.apiService.paginateArray(
      this.filteredTestimonials(),
      this.currentPage(),
      this.itemsPerPage()
    )
  );
  readonly pageNumbers = computed(() =>
    this.apiService.generatePageNumbers(
      this.currentPage(),
      this.paginationInfo().totalPages,
      PAGINATION_CONFIG.MAX_VISIBLE_PAGES
    )
  );

  ngOnInit() {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.TESTIMONIALS.TITLE,
      description: SEO_CONFIG.PAGES.TESTIMONIALS.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.TESTIMONIALS.KEYWORDS,
      breadcrumbs: [{ name: 'Testimonials' }],
      speakable: true
    });

    this.loadTestimonials();
    this.loadTestimonialsPage();
  }

  private loadTestimonialsPage() {
    this.subscriptions.add(
      this.seoService
        .setupPageFromCmsPage('testimonials', {
          breadcrumbs: [{ name: 'Testimonials' }],
          speakable: true,
        })
        .subscribe((page) => {
          if (page) this.testimonialsPage.set(page);
        })
    );
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }

  loadTestimonials() {
    this.loading.set(true);
    this.error.set(null);

    this.subscriptions.add(
      this.apiService.getCachedTestimonials({
        limit: API_CONFIG.MAX_PAGE_LIMIT,
        status: STATUS.ACTIVE
      }).subscribe({
        next: (response: any) => {
          // Handle both direct array and paginated response
          const testimonialData = Array.isArray(response) ? response : response.data || [];

          // Map API fields to component interface — shared field-alias normalization
          const normalizedData = normalizeTestimonials<Testimonial>(testimonialData);

          this.testimonials.set(normalizedData);
          this.filterTestimonials();
          this.loading.set(false);

          // Set Review/AggregateRating schema
          if (normalizedData.length > 0) {
            const avgRating = normalizedData.reduce((sum: number, t: any) => sum + (t.rating || 5), 0) / normalizedData.length;
            this.seoService.setReviewSchema({
              name: this.branding.siteName(),
              ratingValue: Math.round(avgRating * 10) / 10,
              reviewCount: normalizedData.length,
              reviews: normalizedData.slice(0, 10).map((t: any) => ({
                author: t.clientName || t.name || 'Student',
                ratingValue: t.rating || 5,
                reviewBody: t.testimonialText || t.content || '',
                datePublished: t.createdAt || new Date().toISOString()
              }))
            });
          }
        },
        error: (error: any) => {
          this.error.set('Failed to load testimonials. Please try again later.');
          this.loading.set(false);
        }
      })
    );
  }

  filterTestimonials() {
    this.filteredTestimonials.set(this.testimonials());
    this.currentPage.set(1);
  }

  getRatingStars(rating?: number): number[] {
    const starCount = rating || 0;
    return Array(5).fill(0).map((_, i) => i < starCount ? 1 : 0);
  }

  getPagedTestimonials(): Testimonial[] {
    return this.pagedTestimonials();
  }

  testimonialTrackBy(index: number, t: Testimonial): string {
    const id = (t as unknown as { _id?: string; id?: string })._id || (t as unknown as { _id?: string; id?: string }).id;
    return id || `${t.clientName || 'testimonial'}-${index}`;
  }

  getPaginationInfo() {
    return this.paginationInfo();
  }

  getPageNumbers(): number[] {
    return this.pageNumbers();
  }

  nextPage() {
    const info = this.getPaginationInfo();
    if (this.currentPage() < info.totalPages) {
      this.currentPage.set(this.currentPage() + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  prevPage() {
    if (this.currentPage() > 1) {
      this.currentPage.set(this.currentPage() - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  goToPage(page: number) {
    const info = this.getPaginationInfo();
    if (page >= 1 && page <= info.totalPages) {
      this.currentPage.set(page);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
}

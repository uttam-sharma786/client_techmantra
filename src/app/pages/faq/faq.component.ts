

import { Component, OnInit, OnDestroy, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { Subscription } from 'rxjs';
import {
  ERROR_MESSAGES,
  SEO_CONFIG,
  PAGINATION_CONFIG,
  FAQ_SCHEMA_FALLBACK,
  PaginationInfo,
} from '../../core/constants';
import { FAQ } from '../../core/models';
import { scrollToTop } from '../../core/utils/scroll.util';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-faq',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './faq.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FaqComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  private api = inject(ApiService);
  readonly ui = UI;
  private subscriptions = new Subscription();

  openFAQ = signal<string | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  // Pagination signals
  currentPage = signal(1);
  itemsPerPage = signal(PAGINATION_CONFIG.DEFAULT_PAGE_SIZE);
  totalItems = signal(0);
  totalPages = signal(0);
  paginationInfo = signal<PaginationInfo | null>(null);

  faqs = signal<FAQ[]>([]);

  // Computed: Paginated FAQs
  paginatedFAQs = computed(() =>
    this.api.paginateArray(this.faqs(), this.currentPage(), this.itemsPerPage())
  );

  ngOnInit() {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.FAQ.TITLE,
      description: SEO_CONFIG.PAGES.FAQ.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.FAQ.KEYWORDS,
      breadcrumbs: [{ name: 'FAQs' }],
      speakable: true
    });
    this.loadFAQs();
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }

  loadFAQs() {
    this.loading.set(true);
    this.error.set(null);

    this.subscriptions.add(
      this.api.getAllActiveFaqs().subscribe({
        next: (response: any[]) => {
          const faqData = this.api.isArrayNotEmpty(response) ? (response as FAQ[]) : [];
          this.faqs.set(faqData);
          this.totalItems.set(faqData.length);
          this.updatePaginationInfo();
          this.loading.set(false);

          // Keep FAQPage JSON-LD even when the API is empty (minimum schema fallback).
          this.seoService.setFAQSchema(
            faqData.length > 0
              ? faqData.map((faq: any) => ({ question: faq.question, answer: faq.answer }))
              : [...FAQ_SCHEMA_FALLBACK]
          );
        },
        error: () => {
          this.error.set(ERROR_MESSAGES.API.FETCH_FAILED);
          this.loading.set(false);
        }
      })
    );
  }

  toggleFAQ(id: string | undefined) {
    if (!id) return;
    this.openFAQ.set(this.openFAQ() === id ? null : id);
  }

  // Pagination methods using API service utilities
  updatePaginationInfo() {
    const paginationData = this.api.calculatePaginationInfo(
      this.totalItems(),
      this.currentPage(),
      this.itemsPerPage()
    );
    
    this.totalPages.set(paginationData.totalPages);
    this.paginationInfo.set(paginationData);
    
    // Ensure current page is valid
    if (this.currentPage() > paginationData.totalPages && paginationData.totalPages > 0) {
      this.currentPage.set(paginationData.totalPages);
    }
  }

  goToPage(page: number) {
    const maxPage = this.totalPages();
    if (page >= 1 && page <= maxPage) {
      this.currentPage.set(page);
      this.updatePaginationInfo();
      scrollToTop();
    }
  }

  nextPage() {
    this.goToPage(this.currentPage() + 1);
  }

  previousPage() {
    this.goToPage(this.currentPage() - 1);
  }

  getPageNumbers(): number[] {
    return this.api.generatePageNumbers(
      this.currentPage(), 
      this.totalPages(), 
      PAGINATION_CONFIG.MAX_VISIBLE_PAGES
    );
  }
}

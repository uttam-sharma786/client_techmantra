
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, Subscription } from 'rxjs';
import { SeoService } from '../../../core/services/seo.service';
import { ApiService } from '../../../core/services/api.service';
import { BrandingService } from '../../../core/services/branding.service';
import { PageItem, Category } from '../../../core/models';
import { API_CONFIG, CATEGORY_SLUGS, SEO_CONFIG } from '../../../core/constants';
import { UI } from '../../../shared/ui';

@Component({
  selector: 'app-blog-list',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './blog-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlogListComponent implements OnInit, OnDestroy {
  // Injected services
  private seoService = inject(SeoService);
  readonly api = inject(ApiService); // Expose for template
  readonly branding = inject(BrandingService);
  readonly ui = UI;
  private subscriptions = new Subscription();

  // State signals
  loading = signal(true);
  errorMessage = signal('');

  // Data signals
  categoriesData = signal<Category[]>([]);
  posts = signal<PageItem[]>([]);
  
  // Pagination signals
  currentPage = signal(1);
  postsPerPage = 12;

  // Computed: Category map for O(1) lookups - uses API service utility
  categoryMap = computed(() => this.api.createCategoryMap(this.categoriesData()));
  
  // Computed: Pagination info using API service
  paginationInfo = computed(() => 
    this.api.calculatePaginationInfo(this.posts().length, this.currentPage(), this.postsPerPage)
  );
  
  // Computed: Paginated posts using API service
  paginatedPosts = computed(() => 
    this.api.paginateArray(this.posts(), this.currentPage(), this.postsPerPage)
  );

  ngOnInit() {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.BLOG.TITLE,
      description: SEO_CONFIG.PAGES.BLOG.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.BLOG.KEYWORDS,
      breadcrumbs: [{ name: 'Blog' }],
      speakable: true,
    });
    this.loadData();
    this.loadBlogPage();
  }

  private loadBlogPage(): void {
    this.subscriptions.add(
      this.seoService
        .setupPageFromCmsPage('blog', { breadcrumbs: [{ name: 'Blog' }] })
        .subscribe()
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  /**
   * Load data using API service with automatic response unwrapping
   */
  loadData(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    this.subscriptions.add(
      forkJoin({
        categories: this.api.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }),
        pages: this.api.getPagesByCategorySlug(CATEGORY_SLUGS.BLOG),
      }).subscribe({
        next: ({ categories, pages }) => {
          this.categoriesData.set(categories);
          this.posts.set(pages);
          this.loading.set(false);

          // Set ItemList schema for blog posts
          if (pages.length > 0) {
            const listName = `Blog Articles — ${this.branding.siteName()}`;
            const listDesc = 'Latest articles on training, design insights, and industry news.';
            this.seoService.setCollectionPageSchema({
              name: listName,
              description: listDesc,
              numberOfItems: pages.length,
            });
            this.seoService.setItemListSchema({
              name: listName,
              description: listDesc,
              items: pages.map(post => ({
                name: post.title,
                url: `/blog/${post.slug}`,
                image: this.api.getPageImageUrl(post) || undefined,
                description: this.api.getPageExcerpt(post)
              }))
            });
          }
        },
        error: (error) => {
          this.errorMessage.set('Failed to load data: ' + (error.message || 'Unknown error'));
          this.loading.set(false);
        }
      })
    );
  }

  /**
   * Change page using API service validation
   */
  setPage(page: number): void {
    const info = this.api.calculatePaginationInfo(this.posts().length, page, this.postsPerPage);
    this.currentPage.set(info.currentPage);
  }

  /**
   * Get category name using API service utility
   */
  getCatName(catId: string | Category | undefined): string {
    return this.api.getCategoryName(catId, this.categoryMap(), 'Blog');
  }

  /** Remove broken image link — no emoji/icon placeholder on listing cards */
  onCardImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    img.closest('a')?.remove();
  }
}

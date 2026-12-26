
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import { SeoService } from '../../../core/services/seo.service';
import { ApiService } from '../../../core/services/api.service';
import { BrandingService } from '../../../core/services/branding.service';
import { PageItem, Category, findCategoryBySlugOrName } from '../../../core/models';
import { API_CONFIG, CATEGORY_SLUGS } from '../../../core/constants';
import { SafeHtml } from '@angular/platform-browser';
import { UI } from '../../../shared/ui';

@Component({
  selector: 'app-blog-detail',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './blog-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlogDetailComponent implements OnInit, OnDestroy {
  // Injected services
  private seoService = inject(SeoService);
  readonly branding = inject(BrandingService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly api = inject(ApiService); // Expose for template
  readonly ui = UI;
  private subscriptions = new Subscription();
  private activeLoadSubscription: Subscription | null = null;

  // State signals
  loading = signal(true);
  errorMessage = signal('');

  // Data signals
  post = signal<PageItem | null>(null);
  categoriesData = signal<Category[]>([]);
  relatedPosts = signal<PageItem[]>([]);
  
  // Stats from API payload when available
  views = signal(0);
  likes = signal(0);

  // Computed: Category map for O(1) lookups
  categoryMap = computed(() => this.api.createCategoryMap(this.categoriesData()));
  readonly postContent = computed(() => {
    const post = this.post();
    return post ? this.api.getSafeHtml(this.api.getPageContent(post)) : '';
  });

  ngOnInit() {
    this.loadData();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  loadData() {
    this.subscriptions.add(
      this.route.params.subscribe(params => {
        const slug = params['slug'];
        if (slug) {
          this.loadPostBySlug(slug);
        }
      })
    );
  }

  loadPostBySlug(slug: string) {
    this.loading.set(true);
    this.errorMessage.set('');
    this.activeLoadSubscription?.unsubscribe();

    // Load post by slug and categories in parallel
    this.activeLoadSubscription = forkJoin({
      post: this.api.getCachedPageBySlug<PageItem>(slug),
      categories: this.api.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }),
      allPosts: this.api.getPagesByCategorySlug(CATEGORY_SLUGS.BLOG),
    }).subscribe({
      next: ({ post, categories, allPosts }) => {
        if (post) {
          this.post.set(post);
          this.views.set(Number((post as any).views || 0));
          this.likes.set(Number((post as any).likes || 0));
          this.categoriesData.set(categories);
          
          // Update SEO with full page setup — shared entity fallback chain
          this.seoService.setupEntityPage(post, {
            url: `/blog/${post.slug}`,
            parent: { name: 'Blog', url: '/blog' },
          });

          // Set Article schema for rich results
          this.seoService.setArticleSchema({
            headline: post.title,
            description: this.getExcerpt(post),
            image: this.api.getPageImageUrl(post) || '',
            url: `/blog/${post.slug}`,
            datePublished: (post.createdAt instanceof Date ? post.createdAt.toISOString() : post.createdAt) || new Date().toISOString(),
            dateModified: (post.updatedAt instanceof Date ? post.updatedAt.toISOString() : post.updatedAt) || (post.createdAt instanceof Date ? post.createdAt.toISOString() : post.createdAt) || new Date().toISOString(),
            tags: post.tags || [],
            wordCount: this.getContentText(post)?.split(/\s+/).length || 0
          });

          // Load related posts from already fetched data
          this.loadRelatedPostsFromData(post, allPosts);
          this.loading.set(false);
        } else {
          this.loading.set(false);
          this.router.navigate(['/404'], { replaceUrl: true });
        }
      },
      error: () => {
        this.errorMessage.set('Blog post not found');
        this.loading.set(false);
      }
    });
    this.subscriptions.add(this.activeLoadSubscription);
  }

  loadRelatedPostsFromData(currentPost: PageItem, allPosts: PageItem[]) {
    // Filter posts by blog category and exclude current post
    const blogCategory = findCategoryBySlugOrName(this.categoriesData(), CATEGORY_SLUGS.BLOG);
    if (blogCategory?._id) {
      const related = this.api
        .filterSiblingPages(
          allPosts,
          blogCategory._id,
          currentPost._id ? { entityId: currentPost._id } : undefined
        )
        .slice(0, 3);
      this.relatedPosts.set(related);
    } else {
      this.relatedPosts.set([]);
    }
  }

  /**
   * Get category name using utility function
   */
  getCatName(catId: string | Category | undefined): string {
    return this.api.getCategoryName(catId, this.categoryMap(), 'Uncategorized');
  }

  getExcerpt(post: PageItem): string {
    return this.api.getPageExcerpt(post);
  }

  getContent(post: PageItem): SafeHtml {
    return this.postContent() || this.api.getSafeHtml(this.api.getPageContent(post));
  }

  getContentText(post: PageItem): string {
    return this.api.getPageContent(post);
  }

  onImageError(event: Event): void {
    this.api.handleImageError(event, '📝');
  }
}

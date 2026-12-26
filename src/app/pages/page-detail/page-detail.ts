import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { PageItem } from '../../core/models';
import { SafeHtml } from '@angular/platform-browser';

@Component({
  selector: 'app-page-detail',
  imports: [CommonModule, RouterLink, NgOptimizedImage],
  templateUrl: './page-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageDetail implements OnInit {
  // Injected services
  private seoService = inject(SeoService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly api = inject(ApiService); // Expose for template
  private subscriptions = new Subscription();
  private activeLoadSubscription: Subscription | null = null;

  // State signals
  loading = signal(true);
  errorMessage = signal('');

  // Data signals
  page = signal<PageItem | null>(null);
  readonly pageContent = computed(() => {
    const page = this.page();
    return page ? this.api.getSafeHtml(this.api.getPageContent(page)) : '';
  });

  ngOnInit() {
    this.subscriptions.add(
      this.route.params.subscribe(params => {
        const slug = params['slug'];
        if (slug) {
          this.loadPageBySlug(slug);
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  loadPageBySlug(slug: string) {
    this.loading.set(true);
    this.errorMessage.set('');
    this.activeLoadSubscription?.unsubscribe();

    this.activeLoadSubscription = this.api.getCachedPageBySlug<PageItem>(slug).subscribe({
      next: (page) => {
        if (page) {
          this.page.set(page);

          // Update SEO with full page setup
          this.seoService.setupPage({
            title: page.title,
            description: page.shortDesc || this.api.getPageExcerpt(page),
            keywords: page.tags?.join(', ') || '',
            image: this.api.getPageImageUrl(page) || undefined,
            url: `/pages/${page.slug}`,
            breadcrumbs: [
              { name: 'Home', url: '/' },
              { name: page.title }
            ],
            speakable: true
          });

          this.loading.set(false);
        } else {
          this.loading.set(false);
          this.router.navigate(['/404'], { replaceUrl: true });
        }
      },
      error: () => {
        this.errorMessage.set('Page not found');
        this.loading.set(false);
      }
    });
    this.subscriptions.add(this.activeLoadSubscription);
  }
}

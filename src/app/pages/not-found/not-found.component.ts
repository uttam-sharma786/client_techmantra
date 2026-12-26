

import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { SEO_CONFIG } from '../../core/constants';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './not-found.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent implements OnInit, OnDestroy {
  readonly ui = UI;
  private seoService = inject(SeoService);
  private api = inject(ApiService);
  private subscriptions = new Subscription();

  readonly pageTitle = 'Page not found';
  readonly pageDescription = 'The page you are looking for does not exist or has been moved. Use the links below to continue browsing.';
  popularLinks = signal<{ label: string; path: string }[]>([]);

  ngOnInit() {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.NOT_FOUND.TITLE,
      description: SEO_CONFIG.PAGES.NOT_FOUND.DESCRIPTION,
      noIndex: true,
      breadcrumbs: [{ name: 'Page Not Found' }]
    });

    this.subscriptions.add(
      this.api.getPublicCatalogCourses().subscribe({
        next: (courses) => {
          this.popularLinks.set(
            courses
              .filter(c => !!c.slug && !!c.title)
              .slice(0, 6)
              .map(c => ({ label: c.title, path: `/courses/${c.slug}` }))
          );
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }
}

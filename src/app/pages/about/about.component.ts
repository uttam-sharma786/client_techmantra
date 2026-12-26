import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { BrandingService } from '../../core/services/branding.service';
import { PageItem } from '../../core/models';
import { CATEGORY_SLUGS, SEO_CONFIG } from '../../core/constants';
import { SectionHeaderComponent, UI } from '../../shared/ui';
import { CollaborationModelsSectionComponent, FeatureCardsSectionComponent, LeadershipSectionComponent } from '../../shared/components';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [CommonModule, RouterLink, SectionHeaderComponent, CollaborationModelsSectionComponent, FeatureCardsSectionComponent, LeadershipSectionComponent],
  templateUrl: './about.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  readonly api = inject(ApiService);
  readonly branding = inject(BrandingService);
  readonly ui = UI;
  readonly categorySlugs = CATEGORY_SLUGS;
  private subscriptions = new Subscription();

  /** CMS page `about` — drives hero copy, About-section text and image. */
  readonly aboutPage = signal<PageItem | null>(null);
  /** Stats from the CMS `stats` category. */
  readonly stats = signal<{ value: string; label: string; icon: string }[]>([]);

  readonly heroTitle = computed(() => this.aboutPage()?.title || `About ${this.branding.siteName()}`);
  readonly heroDesc = computed(
    () =>
      this.api.stripHtml(this.api.getPageShortDesc(this.aboutPage())).trim() ||
      this.branding.siteDescription()
  );
  readonly aboutImage = computed(() => this.api.getPageImageUrl(this.aboutPage()));
  readonly aboutBody = computed(() =>
    this.api.stripHtml(String(this.aboutPage()?.content || '')).trim()
  );
  readonly highlightStat = computed(() => this.stats()[0] || null);

  ngOnInit() {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.ABOUT.TITLE,
      description: SEO_CONFIG.PAGES.ABOUT.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.ABOUT.KEYWORDS,
      breadcrumbs: [{ name: 'About Us' }],
      speakable: true
    });

    this.subscriptions.add(
      this.api.getCachedPageByIdOrSlug<PageItem>('about').subscribe((page) => {
        this.aboutPage.set(page);
        if (page) {
          this.seoService.setAboutPageSchema({
            name: page.title || this.heroTitle(),
            description: this.heroDesc(),
          });
        }
      })
    );

    this.subscriptions.add(
      this.api.getCmsStats().subscribe((stats) => this.stats.set(stats))
    );
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }
}


import { ChangeDetectionStrategy, Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { PageItem } from '../../core/models';
import { CATEGORY_SLUGS, API_CONFIG } from '../../core/constants';
import { BrandingService } from '../../core/services/branding.service';

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './footer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FooterComponent implements OnInit, OnDestroy {
  // Inject dependencies
  readonly api = inject(ApiService);
  readonly router = inject(Router);
  readonly branding = inject(BrandingService);
  private subscriptions = new Subscription();

  readonly currentYear = new Date().getFullYear();
  /** Social: institute branding API, then environment fallbacks. */
  readonly social = this.branding.social;

  /** Pages that render their own closing CTA — skip the footer CTA banner there. */
  private readonly footerCtaExcludedPaths = new Set(['/', '/workshops']);

  /** Home (own WhatsApp close) & workshops (own full-width CTA banner) — skip footer CTA there. */
  showFooterCta(): boolean {
    const path = (this.router.url.split('?')[0] || '/').replace(/\/+$/, '') || '/';
    return !this.footerCtaExcludedPaths.has(path);
  }

  /** Contact channels — BrandingService already resolves API payload → environment fallback. */
  get contactPhones(): string[] {
    const p = (this.branding.primaryPhone() || '').trim();
    return p ? [p] : [];
  }

  get contactEmails(): string[] {
    const e = (this.branding.primaryEmail() || '').trim();
    return e ? [e] : [];
  }

  get contactAddressLine(): string {
    return this.branding.contactAddressLine();
  }
  readonly quickLinks = [
    { label: 'Courses', path: '/courses' },
    { label: 'Services', path: '/services' },
    { label: 'Blog', path: '/blog' },
    { label: 'FAQs', path: '/faq' },
    { label: 'Gallery', path: '/gallery' },
    { label: 'Testimonials', path: '/testimonials' },
    { label: 'Contact', path: '/contact' }
  ];
  readonly legalLinks = [
    { label: 'Terms and Conditions', path: '/pages/terms-and-condition' },
    { label: 'Privacy Policy', path: '/pages/privacy-policy' }
  ];

  // State
  loading = signal(false);
  loadingBlogs = signal(false);

  // Data signals
  services = signal<PageItem[]>([]);
  latestBlogs = signal<PageItem[]>([]);
  /** Learner count from the CMS `stats` category (first stat mentioning students/learners). */
  studentCount = signal<string>('');

  ngOnInit(): void {
    this.loadServices();
    this.loadLatestBlogs();
    this.subscriptions.add(
      this.api.getCmsStats().subscribe((stats) => {
        const studentStat = stats.find((s) => /student|learner/i.test(s.label));
        if (studentStat) this.studentCount.set(studentStat.value);
      })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  /**
   * Load services from backend with dynamic category lookup
   */
  private loadServices(): void {
    this.loading.set(true);

    this.subscriptions.add(
      this.api.getPagesByCategorySlug(CATEGORY_SLUGS.SERVICES, {
        limit: API_CONFIG.FOOTER_SERVICES_LIMIT,
        status: 'published',
        live: true,
      }).subscribe({
        next: (services: PageItem[]) => {
          const uniqueServices = (services || []).filter((service, index, self) =>
            index === self.findIndex((s) => (s.title || '').trim().toLowerCase() === (service.title || '').trim().toLowerCase())
          );
          this.services.set(uniqueServices);
          this.loading.set(false);
        },
        error: () => {
          this.services.set([]);
          this.loading.set(false);
        }
      })
    );
  }

  /** Latest blog posts — same CMS `blog` category as /blog. */
  private loadLatestBlogs(): void {
    this.loadingBlogs.set(true);
    this.subscriptions.add(
      this.api.getPagesByCategorySlug(CATEGORY_SLUGS.BLOG, {
        limit: API_CONFIG.FOOTER_BLOGS_LIMIT,
        status: 'published',
        live: true,
        sort: 'newest',
      }).subscribe({
        next: (blogs: PageItem[]) => {
          this.latestBlogs.set(blogs || []);
          this.loadingBlogs.set(false);
        },
        error: () => {
          this.latestBlogs.set([]);
          this.loadingBlogs.set(false);
        }
      })
    );
  }
}

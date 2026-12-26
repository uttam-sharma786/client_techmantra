
import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, computed, inject, signal, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { SeoService } from '../../../core/services/seo.service';
import { ApiService } from '../../../core/services/api.service';
import { BrandingService } from '../../../core/services/branding.service';
import { Subscription } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ERROR_MESSAGES, LEAD_POPUP_CONFIG } from '../../../core/constants';
import { hasLeadPopupSessionSeen, markLeadPopupSessionSeen, scheduleAutoLeadPopup } from '../../../core/utils/lead-popup-auto.util';
import { SafeHtml } from '@angular/platform-browser';
import { Course } from '../../../core/models';
import { LeadFormComponent, TaglineBannerComponent } from '../../../shared/components';
import { SectionHeaderComponent, UI } from '../../../shared/ui';

@Component({
  selector: 'app-course-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, LeadFormComponent, SectionHeaderComponent, TaglineBannerComponent],
  templateUrl: './course-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'ngSkipHydration': 'true' }
})
export class CourseDetailComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  readonly api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private subscriptions = new Subscription();
  private activeLoadSubscription: Subscription | null = null;
  private leadPopupAutoCancel: (() => void) | null = null;

  course = signal<Course | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  relatedCourses = signal<Course[]>([]);
  subCourses = signal<Course[]>([]);
  openModules = signal<number[]>([0]);
  activeTab = signal<string>('overview');
  courseFaqs = signal<any[]>([]);
  openFaqIndex = signal<number | null>(null);
  readonly curriculum = computed(() => this.course()?.curriculum || []);
  readonly careerPaths = computed(() => this.course()?.careerPaths || []);
  readonly tools = computed(() => this.course()?.software || []);
  readonly courseContent = computed(() => {
    const c = this.course();
    return c ? this.api.getSafeHtml(this.api.getPageContent(c)) : '';
  });
  readonly careerSupportPillars = computed(() => {
    const c = this.course();
    if (!c) return [];
    const list = (c.highlights || c.features || []).slice(0, 3);
    return list.map((text, index) => ({
      icon: ['fa-certificate', 'fa-user-tie', 'fa-briefcase'][index] || 'fa-circle-check',
      title: text,
      desc: '',
    }));
  });
  readonly enrollmentPerks = computed(() => {
    const c = this.course();
    if (!c) return [];
    const list = (c.highlights || c.features || []).slice(0, 4);
    return list.map((text, index) => ({
      icon: ['fa-certificate', 'fa-briefcase', 'fa-infinity', 'fa-flask'][index] || 'fa-circle-check',
      text,
    }));
  });

  setTab(tab: string): void {
    this.activeTab.set(tab);
  }

  // Environment
  readonly branding = inject(BrandingService);
  readonly ui = UI;

  // Tagline banner — CMS fields only; hidden when the course has none.
  readonly taglineBanner = computed(() => {
    const c = this.course() as any;
    const tagline = String(c?.taglineBanner || '').trim();
    const description = String(c?.taglineDescription || '').trim();
    if (!tagline && !description) return null;
    return {
      tagline,
      eyebrow: String(c?.taglineEyebrow || '').trim(),
      description,
      ctaLabel: String(c?.taglineCtaLabel || '').trim() || 'Explore Courses',
      ctaLink: String(c?.taglineCtaLink || '').trim() || '/courses',
    };
  });

  // Lead form
  showLeadForm = signal(false);
  selectedCourseTitle = signal('');
  selectedCourseSlug = signal('');
  /** 'apply' = full form, 'download' = only email + phone */
  leadFormPurpose = signal<'apply' | 'download'>('apply');

  openLeadForm() {
    this.leadPopupAutoCancel?.();
    this.leadPopupAutoCancel = null;
    markLeadPopupSessionSeen();
    this.selectedCourseTitle.set(this.course()?.title || '');
    this.selectedCourseSlug.set(this.course()?.slug || '');
    this.leadFormPurpose.set('apply');
    this.showLeadForm.set(true);
  }

  openDownloadCurriculumForm() {
    this.selectedCourseTitle.set(this.course()?.title || '');
    this.selectedCourseSlug.set(this.course()?.slug || '');
    this.leadFormPurpose.set('download');
    this.showLeadForm.set(true);
  }

  onLeadFormSubmitted() {
    // If purpose was download, trigger the download after successful submission
    if (this.leadFormPurpose() === 'download') {
      this.downloadCurriculum();
    }
  }

  downloadCurriculum() {
    const course = this.course();
    if (!course) return;

    // Generate curriculum PDF content
    const curriculum = this.getCurriculum();
    if (!curriculum.length) return;

    // Create a simple text/HTML download for curriculum
    const content = this.generateCurriculumContent(course, curriculum);
    const blob = new Blob([content], { type: 'text/html' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${course.title.replace(/[^a-z0-9]/gi, '_')}_Curriculum.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }

  private generateCurriculumContent(course: Course, curriculum: any[]): string {
    const modules = curriculum.map((mod, idx) => `
      <div style="margin-bottom: 20px; padding: 15px; border: 1px solid #ddd; border-radius: 8px;">
        <h3 style="margin: 0 0 10px 0; color: #333;">Module ${idx + 1}: ${mod.title}</h3>
        ${mod.duration ? `<p style="margin: 5px 0; color: #666; font-size: 14px;"><strong>Duration:</strong> ${mod.duration}</p>` : ''}
        ${mod.summary ? `<p style="margin: 10px 0; color: #555;">${mod.summary}</p>` : ''}
        ${mod.topics && mod.topics.length ? `
          <ul style="margin: 10px 0; padding-left: 20px;">
            ${mod.topics.map((topic: string) => `<li style="margin: 5px 0; color: #555;">${topic}</li>`).join('')}
          </ul>
        ` : ''}
      </div>
    `).join('');

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>${course.title} - Curriculum</title>
        <style>
          body { font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
          h1 { color: #c58d21; border-bottom: 2px solid #c58d21; padding-bottom: 10px; }
          h2 { color: #333; margin-top: 30px; }
          .header { text-align: center; margin-bottom: 30px; }
          .footer { margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; text-align: center; color: #666; font-size: 12px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${course.title}</h1>
          ${course.subtitle ? `<p style="font-size: 18px; color: #666;">${course.subtitle}</p>` : ''}
          ${course.duration ? `<p style="color: #888;">Duration: ${course.duration}</p>` : ''}
        </div>
        <h2>Course Curriculum</h2>
        ${modules}
        <div class="footer">
          <p>Generated by ${this.branding.siteName()} | ${environment.siteUrl.replace(/^https?:\/\//, '')}</p>
          <p>For more information, contact us or visit our website</p>
        </div>
      </body>
      </html>
    `;
  }

  ngOnInit() {
    this.subscriptions.add(
      this.route.params.subscribe(params => {
        const slug = params['slug'];
        if (slug) {
          this.loadCourse(slug);
        }
      })
    );
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
    this.leadPopupAutoCancel?.();
    this.leadPopupAutoCancel = null;
  }

  /**
   * Load course data from API by slug
   */
  loadCourse(slug: string) {
    this.loading.set(true);
    this.error.set(null);
    this.activeLoadSubscription?.unsubscribe();
    const loadSubscription = new Subscription();
    this.activeLoadSubscription = loadSubscription;
    this.subscriptions.add(loadSubscription);

    loadSubscription.add(
      this.api.getCachedCourseBySlug<Course>(slug).subscribe({
        next: (courseData) => {
          if (courseData && courseData._id) {
            this.course.set(courseData);

            // Update SEO with breadcrumbs — shared entity fallback chain
            this.seoService.setupEntityPage(courseData, {
              url: `/courses/${courseData.slug}`,
              parent: { name: 'Courses', url: '/courses' },
            });

            // Set course schema with full config
            this.seoService.setCourseSchema({
              name: courseData.title,
              description: this.api.getPageContent(courseData),
              url: `/courses/${courseData.slug}`,
              image: courseData.image ? this.api.getImageUrl(courseData.image) : undefined,
              price: courseData.price || undefined,
              duration: courseData.duration || undefined,
              highlights: courseData.highlights || []
            });

            const streamRef = courseData.streamId;
            const streamId =
              typeof streamRef === 'string'
                ? streamRef
                : streamRef && typeof streamRef === 'object' && '_id' in streamRef
                  ? String((streamRef as { _id?: string })._id)
                  : '';
            if (streamId) {
              loadSubscription.add(
                this.api.getSiblingCoursesInStream(streamId, {
                  entityId: courseData._id,
                  slug: courseData.slug,
                }).subscribe({
                  next: (list) => {
                    this.relatedCourses.set(list.slice(0, 4) as Course[]);
                    this.subCourses.set(list as Course[]);
                  },
                  error: () => {
                    this.relatedCourses.set([]);
                    this.subCourses.set([]);
                  },
                })
              );
            } else {
              this.relatedCourses.set([]);
              this.subCourses.set([]);
            }

            // Fetch FAQs for this specific course (server-side filter by courseId)
            if (courseData._id) {
              loadSubscription.add(
                this.api.getPublicFaqsByCourseId(courseData._id).subscribe({
                  next: (faqs) => this.courseFaqs.set(faqs),
                  error: () => this.courseFaqs.set([]),
                })
              );
            }

            this.leadPopupAutoCancel?.();
            this.leadPopupAutoCancel = scheduleAutoLeadPopup({
              isBrowser: this.isBrowser,
              delayMs: LEAD_POPUP_CONFIG.AUTO_OPEN_DELAY_MS,
              shouldSkip: () => hasLeadPopupSessionSeen(),
              onFire: () => {
                if (this.route.snapshot.params['slug'] !== slug) return;
                this.openLeadForm();
              },
            });
          } else {
            this.loading.set(false);
            this.router.navigate(['/404'], { replaceUrl: true });
            return;
          }

          this.loading.set(false);
        },
        error: () => {
          this.error.set(ERROR_MESSAGES.COURSE.LOAD_FAILED);
          this.loading.set(false);
        }
      })
    );
  }

  /**
   * Get curriculum
   */
  getCurriculum(): { title: string; topics: string[]; duration?: string; summary?: string }[] {
    return this.curriculum();
  }

  /**
   * Stream label for chips / related section (API may populate streamId).
   */
  getStreamName(): string {
    const s = this.course()?.streamId;
    if (s && typeof s === 'object' && 'name' in s) {
      return String((s as { name?: string }).name || '');
    }
    return '';
  }

  /** Career paths from the course record (empty when not provided). */
  getCareerPaths(): string[] {
    return this.careerPaths();
  }

  /** Tools/software from the course record (empty when not provided). */
  getTools(): string[] {
    return this.tools();
  }

  getCareerSupportPillars(): { icon: string; title: string; desc: string }[] {
    return this.careerSupportPillars();
  }

  getEnrollmentPerks(): { icon: string; text: string }[] {
    return this.enrollmentPerks();
  }

  retryLoadCourse() {
    const slug = this.route.snapshot.params['slug'];
    if (slug) {
      this.loadCourse(slug);
    }
  }

  toggleModule(index: number): void {
    this.openModules.update(modules => {
      if (modules.includes(index)) {
        return modules.filter(m => m !== index);
      }
      return [...modules, index];
    });
  }

  toggleFaq(index: number): void {
    this.openFaqIndex.update(current => current === index ? null : index);
  }

  // loadCourseFaqs is now inlined in loadCourse() using getPublicFaqsByCourseId() (SSOT)
}


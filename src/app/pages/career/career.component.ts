import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { BrandingService } from '../../core/services/branding.service';
import { LeadFormComponent } from '../../shared/components';
import { PageItem, Category, findCategoryBySlugOrName, isLiveStatus } from '../../core/models';
import { API_CONFIG, CATEGORY_SLUGS } from '../../core/constants';
import { descendantCategoryIdsSet, pageCategoryId } from '../../core/utils/catalog-scope.util';
import { scrollToElement } from '../../core/utils/scroll.util';

interface JobOpening {
  id: string;
  title: string;
  department: string;
  type: 'Full-time' | 'Part-time' | 'Contract' | 'Internship';
  location: string;
  experience: string;
  posted: string;
  tags: string[];
}

const MAX_CAREER_JOBS = 24;
const MAX_JOB_SCHEMA_ITEMS = 10;
const MAX_CAREER_VALUES = 4;
const MAX_CAREER_PERKS = 6;

interface Perk {
  icon: string;
  title: string;
  description: string;
}

interface Value {
  icon: string;
  title: string;
  description: string;
}

@Component({
  selector: 'app-career',
  standalone: true,
  imports: [CommonModule, RouterLink, LeadFormComponent],
  templateUrl: './career.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CareerComponent implements OnInit, OnDestroy {
  private seo = inject(SeoService);
  private api = inject(ApiService);
  readonly branding = inject(BrandingService);
  private subscriptions = new Subscription();

  readonly showLeadForm = signal(false);
  readonly selectedJob = signal('');
  readonly activeDepartment = signal<string>('All');

  readonly stats = signal<{ value: string; label: string }[]>([]);
  readonly values = signal<Value[]>([]);
  readonly perks = signal<Perk[]>([]);

  readonly jobs = signal<JobOpening[]>([]);

  readonly departments = computed(() => {
    const set = new Set<string>(['All']);
    this.jobs().forEach(j => set.add(j.department));
    return Array.from(set);
  });

  readonly departmentCounts = computed(() => {
    const counts = new Map<string, number>([['All', this.jobs().length]]);
    for (const job of this.jobs()) {
      counts.set(job.department, (counts.get(job.department) || 0) + 1);
    }
    return counts;
  });

  readonly filteredJobs = computed(() => {
    const dept = this.activeDepartment();
    return dept === 'All' ? this.jobs() : this.jobs().filter(j => j.department === dept);
  });

  readonly departmentCount = (dept: string): number =>
    this.departmentCounts().get(dept) || 0;

  setDepartment(dept: string): void {
    this.activeDepartment.set(dept);
  }

  applyForJob(job?: JobOpening): void {
    this.selectedJob.set(job?.title ?? '');
    this.showLeadForm.set(true);
  }

  scrollToOpenings(): void {
    scrollToElement('openings');
  }

  ngOnInit(): void {
    this.loadCareerPage();
    this.loadCareerData();
    this.loadCareerMeta();
    this.subscriptions.add(
      this.api.getCmsStats().subscribe((stats) => this.stats.set(stats))
    );
  }
  private loadCareerPage(): void {
    this.subscriptions.add(
      this.seo
        .setupPageFromCmsPage('career', { breadcrumbs: [{ name: 'Career' }], speakable: true })
        .subscribe()
    );
  }


  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  private loadCareerData(): void {
    this.subscriptions.add(
      this.api.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }).pipe(
        catchError(() => of([] as Category[])),
        switchMap((categories) => {
          const careerCategory = findCategoryBySlugOrName(categories, CATEGORY_SLUGS.CAREER);

          if (!careerCategory?._id) {
            return of({ categories, pages: [] as PageItem[], allowedCatIds: new Set<string>() });
          }

          const allowedCatIds = descendantCategoryIdsSet(categories, careerCategory._id);
          return this.api.getCachedPublicBucketPagesForCategoryIds(
            [...allowedCatIds],
            MAX_CAREER_JOBS
          ).pipe(
            catchError(() => of([] as PageItem[])),
            map((pages) => ({ categories, pages, allowedCatIds }))
          );
        })
      ).subscribe({
        next: ({ categories, pages, allowedCatIds }) => {
          if (!allowedCatIds.size) {
            this.jobs.set([]);
            return;
          }

          const categoryMap = this.api.createCategoryMap(categories);

          // Filter pages defensively — the API request is already scoped to Career category ids.
          const careerPages = pages
            .filter(page => {
              const catId = pageCategoryId(page);
              if (!catId || !allowedCatIds.has(catId)) return false;
              return isLiveStatus(page.status as string | number | undefined);
            })
            .sort(
              (a, b) =>
                new Date((b as any).createdAt || 0).getTime() -
                new Date((a as any).createdAt || 0).getTime()
            )
            .slice(0, MAX_CAREER_JOBS);

          const jobOpenings: JobOpening[] = careerPages.map(page => {
            const rawTags =
              (page as { tags?: string[]; highlights?: string[] }).tags ??
              (page as { highlights?: string[] }).highlights ??
              [];
            const rawRef =
              page.catId ?? (page as { categoryId?: string | Category }).categoryId;
            const cmsCategoryLabel = this.api
              .getCategoryName(rawRef, categoryMap)
              ?.trim();
            return {
              id: page._id || '',
              title: page.title,
              department: cmsCategoryLabel || this.extractDepartment(page),
              type: this.extractJobType(page),
              location: page.subtitle || '',
              experience: this.extractExperience(page),
              posted: this.api.formatDateRelative(page.createdAt) || this.api.formatDate(page.createdAt),
              tags: Array.isArray(rawTags) ? rawTags.filter(Boolean) : [],
            };
          });

          this.jobs.set(jobOpenings);
          if (jobOpenings.length > 0) {
            this.seo.setCollectionPageSchema({
              name: `Careers at ${this.branding.siteName()}`,
              description: 'Current job openings and internship opportunities.',
              numberOfItems: jobOpenings.length,
            });
            this.seo.setJobPostingSchemas(
              careerPages.slice(0, MAX_JOB_SCHEMA_ITEMS).map((page) => ({
                title: page.title,
                description: this.api.getPageExcerpt(page) || page.title,
                url: `/pages/${page.slug}`,
                datePosted: page.createdAt
                  ? new Date(page.createdAt as string | Date).toISOString().split('T')[0]
                  : undefined,
                employmentType: this.mapEmploymentType(this.extractJobType(page)),
                jobLocation: page.subtitle?.trim() || this.branding.localityName(),
              })),
            );
          }
        },
        error: () => {
          this.jobs.set([]);
        },
      })
    );
  }

  private loadCareerMeta(): void {
    this.subscriptions.add(
      this.api.getAllActiveFaqs().pipe(catchError(() => of([]))).subscribe((allFaqs: any[]) => {
        const values = allFaqs.filter(
          (f: any) => String(f.category || '').trim().toLowerCase() === 'career-values'
        );
        const perks = allFaqs.filter(
          (f: any) => String(f.category || '').trim().toLowerCase() === 'career-perks'
        );
        this.values.set(
          values.slice(0, MAX_CAREER_VALUES).map((v: any) => ({
            icon: this.api.getValueIcon(v.question || v.title || ''),
            title: v.question || v.title || '',
            description: this.api.stripHtml(v.answer || v.description || ''),
          }))
        );
        this.perks.set(
          perks.slice(0, MAX_CAREER_PERKS).map((p: any) => ({
            icon: (this.api.getValueIcon(p.question || p.title || '').replace(/^fas\s+/, '') || 'fa-star'),
            title: p.question || p.title || '',
            description: this.api.stripHtml(p.answer || p.description || ''),
          }))
        );
      })
    );
  }

  /** Collect every possible free-text field the CMS may populate for a page. */
  private getPageText(page: PageItem): string {
    const p = page as PageItem & { shortDescription?: string; content?: string };
    return `${page.title || ''} ${page.subtitle || ''} ${p.shortDescription || ''} ${p.shortDesc || ''} ${p.desc || ''} ${p.content || ''}`
      .replace(/<[^>]*>/g, ' ')
      .toLowerCase();
  }

  private extractDepartment(page: PageItem): string {
    const text = this.getPageText(page);
    if (text.includes('engineering') || text.includes('developer') || text.includes('engineer')) return 'Engineering';
    if (text.includes('training') || text.includes('trainer') || text.includes('faculty') || text.includes('instructor')) return 'Training';
    if (text.includes('design') || text.includes('designer')) return 'Design';
    if (text.includes('marketing')) return 'Marketing';
    if (text.includes('operations') || text.includes('counsellor') || text.includes('admission')) return 'Operations';
    return 'General';
  }

  private extractJobType(page: PageItem): 'Full-time' | 'Part-time' | 'Contract' | 'Internship' {
    const text = this.getPageText(page);
    if (text.includes('intern')) return 'Internship';
    if (text.includes('part-time') || text.includes('part time')) return 'Part-time';
    if (text.includes('contract')) return 'Contract';
    return 'Contract';
  }

  private extractExperience(page: PageItem): string {
    const text = this.getPageText(page);
    // Matches "3-5 years", "2+ yrs", "5 yrs", etc.
    const expMatch = text.match(/(\d+\s*[-–+]\s*\d*|\d+\+?)\s*(years?|yrs?)/i);
    if (expMatch) {
      return expMatch[0].replace(/years?/i, 'yrs').replace(/\s+/g, ' ').trim();
    }
    return '';
  }

  private mapEmploymentType(type: JobOpening['type']): string {
    switch (type) {
      case 'Part-time':
        return 'PART_TIME';
      case 'Contract':
        return 'CONTRACTOR';
      case 'Internship':
        return 'INTERN';
      default:
        return 'FULL_TIME';
    }
  }

  badgeClass(type: JobOpening['type']): string {
    switch (type) {
      case 'Full-time':  return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
      case 'Part-time':  return 'bg-blue-500/10 text-blue-700 dark:text-blue-300';
      case 'Contract':   return 'bg-violet-500/10 text-violet-700 dark:text-violet-300';
      case 'Internship': return 'bg-amber-500/10 text-amber-700 dark:text-amber-300';
    }
  }
}

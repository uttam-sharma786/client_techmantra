
import { Component, OnInit, OnDestroy, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HeroBannerComponent, LeadFormComponent, ShortCoursesSectionComponent } from '../../../shared/components';
import { UI } from '../../../shared/ui';
import { Subscription, finalize, of, switchMap } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { SeoService } from '../../../core/services/seo.service';
import { ApiService } from '../../../core/services/api.service';
import { BrandingService } from '../../../core/services/branding.service';
import { PageItem, Category, findCategoryBySlugOrName, isLiveStatus } from '../../../core/models';
import { API_CONFIG, ERROR_MESSAGES, SEO_CONFIG, PAGINATION_CONFIG } from '../../../core/constants';
import {
  alignPublicCoursesOnly,
  categoryParentId,
  dedupePages,
  descendantCategoryIdsSet,
  directChildCategories,
  isShortCoursePage,
  pageCategoryId,
  resolveTrainingTabRoots,
  trainingPageMatchesSeasonTab,
  normalizeEntityId,
} from '../../../core/utils/catalog-scope.util';
import { environment } from '../../../../environments/environment';
import { scrollToTop } from '../../../core/utils/scroll.util';

type Course = PageItem & { featured?: boolean };

type StreamRow = { _id?: string; id?: string; code?: string; name?: string; order?: number };

@Component({
  selector: 'app-courses-list',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, LeadFormComponent, HeroBannerComponent, ShortCoursesSectionComponent],
  templateUrl: './courses-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CoursesListComponent implements OnInit, OnDestroy {
  readonly api = inject(ApiService);
  readonly ui = UI;
  private branding = inject(BrandingService);
  private seoService = inject(SeoService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private subscriptions = new Subscription();



  showLeadForm = signal(false);
  selectedCourseTitle = signal('');
  selectedCourseSlug = signal('');

  openLeadForm(course?: any) {
    this.selectedCourseTitle.set(course?.title || '');
    this.selectedCourseSlug.set(course?.slug || '');
    this.showLeadForm.set(true);
  }

  searchQuery = signal('');
  /** Display tab label: 'all' or stream `name` */
  selectedStreamTab = signal<string>('all');
  /** URL query `stream` code */
  selectedStreamCode = signal<string>('');
  loading = signal(true);
  errorMessage = signal('');

  courses = signal<Course[]>([]);
  private streamsData = signal<StreamRow[]>([]);
  private rawPages = signal<PageItem[]>([]);
  private categoryChildren = signal<Category[]>([]);
  allCategories = signal<Category[]>([]);
  /** Training mode: top-level category tabs (summer/winter) */
  trainingRootChildren = signal<Category[]>([]);
  trainingTabs = computed(() =>
    this.trainingRootChildren().length ? this.trainingRootChildren() : this.categoryChildren()
  );
  /** Selected top-level training category id (Summer / Winter Training — direct children of Training root). */
  selectedTrainingCategoryId = signal<string | null>(null);
  selectedParentCategory = signal<string | null>(null);

  /** Streams sorted by `order`, for tabs */
  streamTabs = computed(() =>
    [...this.streamsData()].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
  );

  /** Category children sorted by name, for tabs (when in category mode) */
  categoryTabs = computed(() => {
    const parentId = this.selectedParentCategory();
    const allCats = this.allCategories();

    if (!parentId) {
      // Show direct children of root category
      const tabs = [...this.categoryChildren()].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      return tabs;
    } else {
      // Show children of selected parent
      const children = allCats.filter(cat => {
        if (!cat._id) return false;
        const pid = categoryParentId(cat);
        const nid = normalizeEntityId(parentId);
        return !!nid && pid === nid;
      });
      const tabs = children.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      return tabs;
    }
  });

  currentPage = signal(1);
  itemsPerPage = signal<number>(PAGINATION_CONFIG.COURSES_PAGE_SIZE);
  paginationInfo = computed(() =>
    this.api.calculatePaginationInfo(
      this.filteredCourses().length,
      this.currentPage(),
      this.itemsPerPage()
    )
  );
  filteredCourses = computed(() => {
    let list = this.courses();
    const q = this.searchQuery().trim().toLowerCase();
    if (q) {
      list = list.filter(
        c =>
          (c.title || '').toLowerCase().includes(q) ||
          this.api.getPageExcerpt(c).toLowerCase().includes(q) ||
          this.getStreamLabel(c).toLowerCase().includes(q)
      );
    }
    return list;
  });

  paginatedCourses = computed(() =>
    this.api.paginateArray(
      this.filteredCourses(),
      this.paginationInfo().currentPage,
      this.itemsPerPage()
    )
  );

  /** Check if we're in category filter mode (e.g., training page) */
  isCategoryMode = computed(() => !!this.route.snapshot.data['categoryFilter']);

  /** Training mode specifically (categoryFilter === 'training') */
  isTrainingMode = computed(() => (this.route.snapshot.data['categoryFilter'] || '') === 'training');

  /** Get detail route path based on mode */
  getDetailRoute(course: PageItem): string[] {
    return this.isCategoryMode() ? ['/pages', course.slug] : ['/courses', course.slug];
  }

  /** Get breadcrumb for current category navigation */
  getCategoryBreadcrumb(): string {
    const parentId = this.selectedParentCategory();
    if (!parentId) return '';

    const parent = this.allCategories().find(cat => cat._id === parentId);
    return parent?.name || '';
  }

  /** Go back to parent level in category hierarchy */
  goBackToParent(): void {
    this.selectedParentCategory.set(null);
    this.selectedStreamTab.set('all');
    this.applyListingScope();
  }

  ngOnInit() {
    // Check if route has category filter (for training page)
    const categoryFilter = this.route.snapshot.data['categoryFilter'];

    this.seoService.setupPage({
      title: this.route.snapshot.data['title'] || SEO_CONFIG.PAGES.COURSES.TITLE,
      description: SEO_CONFIG.PAGES.COURSES.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.COURSES.KEYWORDS,
      breadcrumbs: [{ name: 'Courses' }],
      speakable: true,
    });

    this.subscriptions.add(
      this.route.queryParams.subscribe(params => {
        const searchParam = (params['search'] || '').trim();
        this.searchQuery.set(searchParam);
        const legacyCategory = params['category'] || '';
        const streamCode = (params['stream'] || '').trim();
        this.selectedStreamCode.set(streamCode);

        if (legacyCategory && !streamCode) {
          this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { category: null, stream: legacyCategory },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          });
          return;
        }

        this.syncTabFromRoute();
        if (this.rawPages().length > 0) {
          this.applyListingScope();
        }
        this.currentPage.set(1);
      })
    );

    this.loadData();
    this.loadCoursesPage();
  }

  private loadCoursesPage(): void {
    this.subscriptions.add(
      this.seoService
        .setupPageFromCmsPage('courses', { breadcrumbs: [{ name: 'Courses' }] })
        .subscribe()
    );
  }

  loadData(): void {
    this.loading.set(true);
    this.errorMessage.set('');

    const categoryFilter = this.route.snapshot.data['categoryFilter'];

    // If category filter is set (e.g., for training page), fetch pages with populated categoryId
    if (categoryFilter) {
      this.subscriptions.add(
        this.api
          .getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT })
          .pipe(
            switchMap((categories: Category[]) => {
              const rootCategory = findCategoryBySlugOrName(categories, categoryFilter);
              if (!rootCategory?._id) {
                return of({
                  categories,
                  pages: [] as PageItem[],
                  categoryChildren: [] as Category[],
                  trainingRootChildren: [] as Category[],
                  selectedTrainingCategoryId: null as string | null,
                  pageScope: new Set<string>(),
                  rootFound: false,
                });
              }

              const rootId = rootCategory._id;
              const allowedCatIds = descendantCategoryIdsSet(categories, rootId);
              const children = directChildCategories(categories, rootId);

              let pageScope = allowedCatIds;
              let trainingTop: Category[] = [];
              let selectedTrainingId: string | null = null;

              if (categoryFilter === 'training') {
                trainingTop = resolveTrainingTabRoots(categories, rootId);
                const seasonScope = new Set<string>();
                for (const tab of trainingTop) {
                  const tid = normalizeEntityId(tab._id);
                  if (!tid) continue;
                  descendantCategoryIdsSet(categories, tid).forEach(id => seasonScope.add(id));
                }
                pageScope = seasonScope.size > 0 ? seasonScope : allowedCatIds;
                selectedTrainingId = normalizeEntityId(trainingTop[0]?._id) ?? null;
              }

              const categoryIdsForApi = [...pageScope];
              return this.api
                .getCachedPublicBucketPagesForCategoryIds(categoryIdsForApi, API_CONFIG.MAX_PAGE_LIMIT)
                .pipe(
                  map(pages => ({
                    categories,
                    pages,
                    categoryChildren: children,
                    trainingRootChildren: categoryFilter === 'training' ? trainingTop : [],
                    selectedTrainingCategoryId:
                      categoryFilter === 'training' ? selectedTrainingId : null,
                    pageScope,
                    rootFound: true,
                  }))
                );
            }),
            catchError(() =>
              of({
                categories: [] as Category[],
                pages: [] as PageItem[],
                categoryChildren: [] as Category[],
                trainingRootChildren: [] as Category[],
                selectedTrainingCategoryId: null as string | null,
                pageScope: new Set<string>(),
                rootFound: false,
              })
            ),
            finalize(() => this.loading.set(false))
          )
          .subscribe({
            next: ctx => {
              this.allCategories.set(ctx.categories);
              this.categoryChildren.set(ctx.categoryChildren);
              this.trainingRootChildren.set(ctx.trainingRootChildren);
              this.selectedTrainingCategoryId.set(ctx.selectedTrainingCategoryId);

              if (!ctx.rootFound) {
                this.streamsData.set([]);
                this.rawPages.set([]);
                this.syncTabFromRoute();
                this.applyListingScope();
                return;
              }

              const filteredPages = ctx.pages.filter((page: PageItem) => {
                const catId = pageCategoryId(page);
                if (!catId || !ctx.pageScope.has(catId)) return false;
                if (isShortCoursePage(page)) return false;
                return isLiveStatus(page.status as string | number | undefined);
              });

              this.streamsData.set([]);
              this.rawPages.set(dedupePages(filteredPages));
              this.syncTabFromRoute();
              this.applyListingScope();
            },
            error: () => {
              this.errorMessage.set(ERROR_MESSAGES.API.FETCH_FAILED);
            },
          })
      );
    } else {
      // Normal course listing - use catalog data
      this.subscriptions.add(
        this.api
          .getPublicCatalogData()
          .pipe(catchError(() => of({ streams: [], courses: [] as PageItem[] })))
          .pipe(finalize(() => this.loading.set(false)))
          .subscribe({
            next: ({ courses, streams }) => {
              const alignedCourses = alignPublicCoursesOnly(courses || [], environment.publicInstituteId)
                .filter(c => !isShortCoursePage(c));
              this.streamsData.set((streams || []) as StreamRow[]);
              this.rawPages.set(dedupePages(alignedCourses));
              this.syncTabFromRoute();
              this.applyListingScope();
            },
            error: () => {
              this.errorMessage.set(ERROR_MESSAGES.API.FETCH_FAILED);
            },
          })
      );
    }
  }

  private syncTabFromRoute(): void {
    const code = this.selectedStreamCode();
    if (!code) {
      this.selectedStreamTab.set('all');
      return;
    }
    const st = this.streamsData().find(s => s.code === code);
    this.selectedStreamTab.set(st?.name || code);
  }

  /** Scoped pool: optional stream/category filter; institute alignment is already in rawPages. */
  private applyListingScope(): void {
    const pages = this.rawPages();
    this.errorMessage.set('');

    let pool = pages.map((page, index) => ({ ...page, featured: index < 3 }) as Course);

    // Category mode filtering (for training page)
    if (this.isCategoryMode()) {
      // Training: tabs are top-level categories (Summer/Winter)
      if (this.isTrainingMode()) {
        const tabId = this.selectedTrainingCategoryId();
        if (tabId) {
          const cats = this.allCategories();
          pool = pool.filter(c => trainingPageMatchesSeasonTab(pageCategoryId(c), tabId, cats));
        }
      } else {
        // Generic category drilldown mode (legacy)
        const selectedTab = this.selectedStreamTab();
        const selectedParentId = this.selectedParentCategory();

        if (selectedTab === 'all' && selectedParentId) {
          const allowed = this.collectCategoryScopeIds(selectedParentId);
          pool = pool.filter(c => {
            const catId = pageCategoryId(c);
            return !!catId && allowed.has(catId);
          });
        } else if (selectedTab !== 'all') {
          const selectedCat = this.categoryTabs().find(cat => cat.name === selectedTab);
          if (selectedCat?._id) {
            const allowed = this.collectCategoryScopeIds(selectedCat._id);
            pool = pool.filter(c => {
              const catId = pageCategoryId(c);
              return !!catId && allowed.has(catId);
            });
          }
        }
      }
    } else {
      // Stream mode filtering (for courses page)
      const streamCode = this.selectedStreamCode();
      if (streamCode) {
        const st = this.streamsData().find(s => s.code === streamCode);
        const sid = st ? String(st._id ?? st.id ?? '') : '';
        if (sid) {
          pool = pool.filter(c => {
            const cid = this.api.extractId((c as { streamId?: string | { _id?: string } }).streamId);
            return cid != null && String(cid) === sid;
          });
        }
      }
    }

    this.courses.set(pool);

    if (pool.length > 0) {
      const basePath = this.isCategoryMode() ? '/pages' : '/courses';
      const siteName = this.branding.siteName();
      const listName = `${siteName} Course Catalog — AI, Full Stack, VFX & CAD`;
      const listDesc = `Browse AI & ML, full stack & web development, VFX & animation, CAD & engineering programs at ${siteName}.`;
      this.seoService.setCollectionPageSchema({
        name: listName,
        description: listDesc,
        numberOfItems: pool.length,
      });
      this.seoService.setItemListSchema({
        name: listName,
        description: listDesc,
        items: pool.map(course => ({
          name: course.title,
          url: `${basePath}/${course.slug}`,
          image: this.api.getPageImageUrl(course) || undefined,
          description: this.api.getPageExcerpt(course),
        })),
      });
    }
  }

  getCategoryLabel(course: PageItem): string {
    const catRef = (course as any).catId || (course as any).categoryId;
    if (typeof catRef === 'object' && catRef?.name) {
      return catRef.name;
    }
    const id = pageCategoryId(course);
    if (id) {
      const cat = this.allCategories().find(c => normalizeEntityId(c._id) === id);
      return cat?.name || '';
    }
    return '';
  }

  getStreamLabel(course: PageItem): string {
    // In category mode, show category name
    if (this.isCategoryMode()) {
      return this.getCategoryLabel(course);
    }
    // In stream mode, show stream name
    const sid = this.api.extractId((course as { streamId?: string | { _id?: string } }).streamId);
    if (!sid) return '';
    const st = this.streamsData().find(s => String(s._id ?? s.id ?? '') === String(sid));
    return st?.name || '';
  }

  /** Tab labels for template: 'all' + each stream/category name */
  getStreamFilterLabels(): string[] {
    if (this.isCategoryMode()) {
      const tabs = this.categoryTabs();
      return tabs.length ? ['all', ...tabs.map(c => c.name || 'Category')] : ['all'];
    }
    const tabs = this.streamTabs();
    return tabs.length ? ['all', ...tabs.map(s => s.name || s.code || 'Stream')] : ['all'];
  }

  setStreamTab(label: string): void {
    if (label === 'all') {
      this.selectedStreamTab.set('all');
      this.selectedParentCategory.set(null);
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { stream: null, category: null },
        queryParamsHandling: 'merge',
      });
    } else if (!this.isCategoryMode()) {
      // Stream mode - update query params
      const st = this.streamTabs().find(s => (s.name || s.code) === label);
      if (st?.code) {
        this.selectedStreamTab.set(label);
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { stream: st.code, category: null },
          queryParamsHandling: 'merge',
        });
      }
    } else {
      // Category mode - check if it's a parent category with children
      const selectedCat = this.categoryTabs().find(cat => cat.name === label);

      if (selectedCat?._id) {
        const allCats = this.allCategories();

        const children = allCats.filter(cat => categoryParentId(cat) === selectedCat._id);

        const hasChildren = children.length > 0;

        if (hasChildren) {
          // This category has children - show them
          this.selectedParentCategory.set(selectedCat._id);
          this.selectedStreamTab.set('all'); // Reset to show all children
        } else {
          // Leaf category - filter pages
          this.selectedStreamTab.set(label);
          this.selectedParentCategory.set(null);
        }
      }
    }

    // Category mode - no query params needed, just apply filter
    this.applyListingScope();
    this.currentPage.set(1);
    scrollToTop();
  }

  getStreamTabCount(label: string): number {
    const raw = this.rawPages();
    if (label === 'all') return raw.length;

    if (this.isCategoryMode()) {
      const cat = this.categoryTabs().find(c => c.name === label);
      if (!cat?._id) return 0;
      const ids = descendantCategoryIdsSet(this.allCategories(), cat._id);
      return raw.filter(page => {
        const id = pageCategoryId(page);
        return !!id && ids.has(id);
      }).length;
    } else {
      // Stream mode counting
      const st = this.streamTabs().find(s => (s.name || s.code) === label);
      if (!st) return 0;
      const sid = String(st._id ?? st.id ?? '');
      if (!sid) return 0;
      return raw.filter(
        c =>
          String(this.api.extractId((c as { streamId?: string | { _id?: string } }).streamId) || '') === sid
      ).length;
    }
  }

  /** Category id scope: self + every descendant (handles `parent` or `parentId` from API). */
  private collectCategoryScopeIds(categoryId: string): Set<string> {
    return descendantCategoryIdsSet(this.allCategories(), categoryId);
  }

  getCategoryCardCount(categoryId: string): number {
    const ids = this.collectCategoryScopeIds(categoryId);
    return this.rawPages().filter(page => {
      const catId = pageCategoryId(page);
      return !!catId && ids.has(catId);
    }).length;
  }

  getCategoryImage(cat: Category): string {
    const image = (cat as unknown as { image?: string }).image || '';
    return image ? this.api.getImageUrl(image) : '';
  }

  setTrainingCategory(cat: Category): void {
    const id = normalizeEntityId(cat._id);
    if (!id) return;
    this.selectedTrainingCategoryId.set(id);
    this.currentPage.set(1);
    this.applyListingScope();
    scrollToTop();
  }

  /** Compare normalized ids so selection state matches `selectedTrainingCategoryId` (string). */
  isTrainingTabSelected(cat: Category): boolean {
    const cid = normalizeEntityId(cat._id);
    const sel = this.selectedTrainingCategoryId();
    return !!cid && !!sel && cid === sel;
  }

  getTrainingTabCount(cat: Category): number {
    const tid = normalizeEntityId(cat._id);
    if (!tid) return 0;
    const cats = this.allCategories();
    return this.rawPages().filter(p => trainingPageMatchesSeasonTab(pageCategoryId(p), tid, cats)).length;
  }

  resetFilters() {
    this.searchQuery.set('');
    this.setStreamTab('all');
    this.currentPage.set(1);
  }

  goToPage(page: number) {
    const maxPage = this.paginationInfo()?.totalPages || 1;
    if (page >= 1 && page <= maxPage) {
      this.currentPage.set(page);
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
      this.paginationInfo()?.totalPages || 1,
      PAGINATION_CONFIG.MAX_VISIBLE_PAGES
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }
}

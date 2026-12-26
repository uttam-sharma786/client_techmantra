import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, computed, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PAGINATION_CONFIG } from '../../../core/constants';
import { PageItem } from '../../../core/models';
import { alignPublicCoursesOnly, dedupePages, isShortCoursePage } from '../../../core/utils/catalog-scope.util';
import { ApiService } from '../../../core/services/api.service';
import { environment } from '../../../../environments/environment';
import { SectionHeaderComponent, UI } from '../../ui';

/**
 * Short Courses section — driven by the course catalog.
 *
 * Admin marks a course as a short course via the "Short Course" toggle
 * on the course form (`isShortCourse` on the Course model). No separate
 * CMS pages/categories — the course record is the single source of truth.
 * Cards link to `/courses/{slug}` using the shared public catalog cache.
 * The section hides itself when no short courses are published.
 */
@Component({
  selector: 'app-short-courses-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, SectionHeaderComponent],
  templateUrl: './short-courses-section.component.html',
})
export class ShortCoursesSectionComponent implements OnInit {
  readonly sectionClass = input<string>('');
  readonly headerSize = input<'sm' | 'md'>('sm');
  /** Items per page (defaults to PAGINATION_CONFIG.SHORT_COURSES_PAGE_SIZE = 6). */
  readonly itemsPerPage = input<number>(PAGINATION_CONFIG.SHORT_COURSES_PAGE_SIZE);

  readonly ui = UI;
  readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sectionEl = viewChild<ElementRef<HTMLElement>>('sectionEl');
  private readonly courses = signal<PageItem[]>([]);
  readonly currentPage = signal(1);

  readonly paginationInfo = computed(() =>
    this.api.calculatePaginationInfo(
      this.courses().length,
      this.currentPage(),
      this.itemsPerPage()
    )
  );

  readonly items = computed<PageItem[]>(() =>
    this.api.paginateArray(
      this.courses(),
      this.paginationInfo().currentPage,
      this.itemsPerPage()
    )
  );

  readonly pageNumbers = computed<number[]>(() =>
    this.api.generatePageNumbers(
      this.paginationInfo().currentPage,
      this.paginationInfo().totalPages || 1,
      PAGINATION_CONFIG.MAX_VISIBLE_PAGES
    )
  );

  ngOnInit(): void {
    this.api
      .getPublicCatalogCourses()
      .pipe(catchError(() => of([] as PageItem[])), takeUntilDestroyed(this.destroyRef))
      .subscribe((courses) => {
        const aligned = alignPublicCoursesOnly(courses || [], environment.publicInstituteId);
        this.courses.set(dedupePages(aligned.filter(isShortCoursePage)));
        this.currentPage.set(1);
      });
  }

  goToPage(page: number): void {
    const maxPage = this.paginationInfo().totalPages || 1;
    if (page < 1 || page > maxPage || page === this.paginationInfo().currentPage) return;
    this.currentPage.set(page);
    this.sectionEl()?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  getSummary(item: PageItem): string {
    const raw = this.api.getPageShortDesc(item) || item.content || '';
    return raw ? this.api.getExcerpt(raw, 95) : '';
  }
}

import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { CATEGORY_SLUGS } from '../../../core/constants';
import { Category, PageItem } from '../../../core/models';
import { ApiService } from '../../../core/services/api.service';
import { pageUrlSegment } from '../../../core/utils/slug.util';
import { SectionHeaderComponent, UI } from '../../ui';

@Component({
  selector: 'app-collaboration-models-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, SectionHeaderComponent],
  templateUrl: './collaboration-models-section.component.html',
})
export class CollaborationModelsSectionComponent implements OnInit {
  readonly sectionClass = input<string>('');
  readonly ui = UI;
  readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);

  industryItems = signal<PageItem[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  /** CMS `industry` category — drives the section header (name/description). */
  readonly category = signal<Category | null>(null);
  readonly categoryName = computed(() => String(this.category()?.name || '').trim());
  readonly categoryDesc = computed(() => {
    const c = this.category() as unknown as Record<string, unknown> | null;
    return String(c?.['shortDescription'] || c?.['shortDesc'] || c?.['description'] || c?.['desc'] || '').trim();
  });

  ngOnInit(): void {
    this.loadIndustryData();
  }

  loadIndustryData(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      items: this.api
        .getPagesByCategorySlug(CATEGORY_SLUGS.INDUSTRY, {
          limit: 12,
          status: 'published',
          live: true,
          sort: 'newest',
        })
        .pipe(catchError(() => of([] as PageItem[]))),
      category: this.api.getCategoryBySlug(CATEGORY_SLUGS.INDUSTRY).pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items, category }) => {
          this.industryItems.set(items || []);
          this.category.set(category);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Failed to load industry collaboration items');
          this.loading.set(false);
        },
      });
  }

  getItemImage(item: PageItem): string {
    return this.api.getPageImageUrl(item);
  }

  getItemSlug(item: PageItem): string {
    return pageUrlSegment(item);
  }
}


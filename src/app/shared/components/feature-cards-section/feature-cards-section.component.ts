import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Category, PageItem } from '../../../core/models';
import { ApiService } from '../../../core/services/api.service';
import { SectionHeaderComponent, UI } from '../../ui';

/** Normalized card shape built from CMS PageItems. */
export interface FeatureCardItem {
  icon: string;
  title: string;
  desc: string;
  image: string;
  slug?: string;
}

/**
 * Fully CMS-driven icon-card section (e.g. "Why us", "Our Foundation", "Core Values").
 *
 * Header copy comes from the CMS category (`name`, `description`/`shortDescription`)
 * and cards from its pages — everything is managed in Admin → Categories/Pages.
 * The section hides itself when the CMS category has no published pages.
 */
@Component({
  selector: 'app-feature-cards-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, SectionHeaderComponent],
  templateUrl: './feature-cards-section.component.html',
})
export class FeatureCardsSectionComponent implements OnInit {
  readonly sectionClass = input<string>('');
  /** Optional header overrides — otherwise the CMS category name/description is used. */
  readonly eyebrow = input<string>('');
  readonly title = input<string>('');
  readonly description = input<string>('');
  readonly headerSize = input<'sm' | 'md'>('sm');
  readonly columns = input<3 | 4>(3);
  /** CMS category slug that owns both the header text and the card pages. */
  readonly categorySlug = input.required<string>();

  readonly ui = UI;
  readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cmsItems = signal<PageItem[]>([]);
  private readonly category = signal<Category | null>(null);

  readonly categoryName = computed(() => String(this.category()?.name || '').trim());
  readonly categoryDesc = computed(() => {
    const c = this.category() as unknown as Record<string, unknown> | null;
    return String(c?.['shortDescription'] || c?.['shortDesc'] || c?.['description'] || c?.['desc'] || '').trim();
  });

  readonly items = computed<FeatureCardItem[]>(() =>
    this.cmsItems()
      .map((p) => {
        const icon = String(p.icon || '').trim();
        return {
          icon: /\b(fas|far|fab|fa-solid|fa-regular|fa-brands)\b/.test(icon) ? icon : icon ? `fas ${icon}` : '',
          title: String(p.title || '').trim(),
          desc: this.api.stripHtml(this.api.getPageShortDesc(p)).trim(),
          image: this.api.getEntityImageUrl(p),
          slug: p.slug,
        };
      })
      .filter((i) => i.title.length > 0)
  );

  onImageError(item: FeatureCardItem, event: Event): void {
    item.image = '';
    const target = event.target as HTMLElement;
    if (target) {
      target.style.display = 'none';
    }
  }

  ngOnInit(): void {
    const slug = this.categorySlug().trim();
    if (!slug) return;
    forkJoin({
      pages: this.api
        .getPagesByCategorySlug(slug, { status: 'published', live: true, sort: 'oldest' })
        .pipe(catchError(() => of([] as PageItem[]))),
      category: this.api.getCategoryBySlug(slug).pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ pages, category }) => {
        this.cmsItems.set(pages || []);
        this.category.set(category);
      });
  }
}

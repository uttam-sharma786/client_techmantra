import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { CATEGORY_SLUGS } from '../../../core/constants';
import { Category, PageItem, TeamMember } from '../../../core/models';
import { ApiService } from '../../../core/services/api.service';
import { SectionHeaderComponent, UI } from '../../ui';

/**
 * Leadership / team section — self-fetching from the CMS `team` category.
 * Large centered-avatar cards; section hides itself when CMS has no members.
 */
@Component({
  selector: 'app-leadership-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, SectionHeaderComponent],
  templateUrl: './leadership-section.component.html',
})
export class LeadershipSectionComponent implements OnInit {
  readonly sectionClass = input<string>('');

  readonly ui = UI;
  readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly teamMembers = signal<TeamMember[]>([]);
  private readonly category = signal<Category | null>(null);

  readonly categoryName = computed(() => String(this.category()?.name || '').trim());
  readonly categoryDesc = computed(() => {
    const c = this.category() as unknown as Record<string, unknown> | null;
    return String(c?.['shortDescription'] || c?.['shortDesc'] || c?.['description'] || c?.['desc'] || '').trim();
  });

  ngOnInit(): void {
    forkJoin({
        members: this.api
          .getPagesByCategorySlug(CATEGORY_SLUGS.TEAM, { status: 'published', sort: 'oldest' })
          .pipe(
            map((pages) =>
              (pages || []).map((page: PageItem) => ({
                name: page.title,
                designation: page.subtitle || 'Team Member',
                image: page.image || '',
                // CMS content is HTML — strip tags so the card never shows raw markup.
                bio: this.api.stripHtml(page.content || page.desc || page.description || '').trim(),
              })) as TeamMember[]
            ),
            catchError(() => of([] as TeamMember[]))
          ),
        category: this.api.getCategoryBySlug(CATEGORY_SLUGS.TEAM).pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ members, category }) => {
        this.teamMembers.set(members);
        this.category.set(category);
      });
  }
}

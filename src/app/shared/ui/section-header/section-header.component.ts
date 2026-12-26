import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { UI } from '../ui.classes';

/**
 * Reusable section header.
 * Renders eyebrow + title + description with optional inline CTA.
 *
 *  <app-section-header
 *    eyebrow="Career Tracks"
 *    title="Curated programs for every ambition"
 *    description="Industry mentors. Live projects. Job-ready outcomes."
 *    ctaLabel="All courses"
 *    ctaLink="/courses"
 *  />
 */
@Component({
  selector: 'app-section-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink],
  templateUrl: './section-header.component.html',
})
export class SectionHeaderComponent {
  readonly eyebrow = input<string>('');
  readonly title = input.required<string>();
  readonly description = input<string>('');
  readonly ctaLabel = input<string>('');
  readonly ctaLink = input<string | null>(null);
  readonly align = input<'left' | 'center' | 'split'>('split');
  readonly size = input<'sm' | 'md'>('md');

  readonly ui = UI;
}

import { Component, input, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

/**
 * Tagline Banner — Reusable full-width callout component.
 * Used on course detail, workshop pages, etc.
 */
@Component({
  selector: 'app-tagline-banner',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tagline-banner.component.html',
})
export class TaglineBannerComponent {
  readonly tagline = input('Become Smarter & Efficient with AI');
  readonly eyebrow = input('');
  readonly description = input('');
  readonly ctaLabel = input('');
  readonly ctaLink = input('');
  readonly showPhone = input(false);
  readonly phone = input('');
}

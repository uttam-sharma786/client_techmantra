import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';

/**
 * Mobile bottom navigation bar — 5 icons, center is a prominent CTA.
 *
 * Visible only on `<lg` viewports.
 * Center CTA emits `applyClicked` so the parent (layout) can open the lead form.
 */
@Component({
  selector: 'app-mobile-bottom-nav',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mobile-bottom-nav.component.html',
})
export class MobileBottomNavComponent {
  readonly applyClicked = output<void>();
}

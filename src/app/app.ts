import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { ViewportScroller } from '@angular/common';
import { ThemeService } from './core/services/theme.service';
import { AnalyticsService } from './core/services/analytics.service';
import { BrandingService } from './core/services/branding.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.html'
})
export class App implements OnInit {
  private router = inject(Router);
  private viewportScroller = inject(ViewportScroller);
  private destroyRef = inject(DestroyRef);
  /** Eager init so theme class applies before layout paints. */
  private readonly _theme = inject(ThemeService);
  private readonly _analytics = inject(AnalyticsService);
  private readonly branding = inject(BrandingService);

  ngOnInit() {
    this.branding.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this._analytics.init();

    // Scroll to top on route change
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.viewportScroller.scrollToPosition([0, 0]);
    });
  }
}

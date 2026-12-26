import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './header/header.component';
import { FooterComponent } from './footer/footer.component';
import { MobileBottomNavComponent, UI } from '../shared/ui';
import { LeadFormComponent } from '../shared/components';
import { BrandingService } from '../core/services/branding.service';

@Component({
  selector: 'app-layout',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, HeaderComponent, FooterComponent, MobileBottomNavComponent, LeadFormComponent],
  templateUrl: './layout.component.html',
})
export class LayoutComponent {
  readonly ui = UI;
  private readonly branding = inject(BrandingService);
  readonly showLeadForm = signal(false);
  readonly socialDock = computed(() => {
    const s = this.branding.social();
    return [
      { label: 'Facebook', brandClass: 'bg-[#1877f2]', icon: 'fab fa-facebook-f', url: s.facebook },
      { label: 'X (Twitter)', brandClass: 'bg-black', icon: 'fab fa-x-twitter', url: s.twitter },
      { label: 'LinkedIn', brandClass: 'bg-[#0a66c2]', icon: 'fab fa-linkedin-in', url: s.linkedin },
      { label: 'Instagram', brandClass: 'bg-[linear-gradient(45deg,#f09433,#e6683c,#dc2743,#cc2366,#bc1888)]', icon: 'fab fa-instagram', url: s.instagram },
      { label: 'YouTube', brandClass: 'bg-[#ff0000]', icon: 'fab fa-youtube', url: s.youtube },
    ];
  });
}

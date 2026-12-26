import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { ApiService } from '../../core/services/api.service';
import { BrandingService } from '../../core/services/branding.service';
import { SeoService } from '../../core/services/seo.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

interface CertificateVerification {
  verified: boolean;
  certificate: {
    certificateNumber: string;
    type: string;
    studentName: string;
    enrollmentNumber: string;
    courseName?: string;
    batchName?: string;
    stream?: string;
    fathersName?: string;
    title: string;
    description?: string;
    content?: string;
    issueDate: string;
    status: string;
    validFrom?: string;
    validTo?: string;
    grade?: string;
    percentage?: number;
    cgpa?: number;
    division?: string;
    revokedReason?: string;
  };
}

@Component({
  selector: 'app-verify',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './verify.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);
  private title = inject(Title);
  readonly branding = inject(BrandingService);
  private seoService = inject(SeoService);
  private destroyRef = inject(DestroyRef);

  loading = signal(true);
  error = signal('');
  verification = signal<CertificateVerification | null>(null);

  ngOnInit() {
    this.title.setTitle(`Certificate Verification — ${this.branding.siteName()}`);
    this.seoService.setupPage({
      title: `Certificate Verification — ${this.branding.siteName()}`,
      description: `Verify certificate authenticity issued by ${this.branding.siteName()} using the official verification code.`,
      breadcrumbs: [{ name: 'Verify Certificate' }],
      noIndex: true,
      type: 'WebPage',
    });

    const code = this.route.snapshot.params['code'];
    if (!code) {
      this.error.set('Invalid verification code');
      this.loading.set(false);
      return;
    }

    this.verifyCertificate(code);
  }

  private verifyCertificate(code: string) {
    this.api.get<CertificateVerification>(`/certificates/verify/${encodeURIComponent(code)}`).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (response) => {
        this.verification.set(response);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Certificate not found or invalid verification code');
        this.loading.set(false);
      }
    });
  }

  private static readonly STATUS_BADGE_BASE =
    'inline-block rounded-full border px-4 py-2 text-sm font-semibold uppercase tracking-wide';

  /** Certificate status badge colors — Tailwind utilities (light + dark). */
  getStatusClass(status: string): string {
    switch (status?.toLowerCase()) {
      case 'issued':
      case 'generated':
      case 'dispatched':
        return `${VerifyComponent.STATUS_BADGE_BASE} border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-200`;
      case 'revoked':
        return `${VerifyComponent.STATUS_BADGE_BASE} border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-200`;
      default:
        return `${VerifyComponent.STATUS_BADGE_BASE} border-red-200 bg-red-100 text-red-800 dark:border-red-400/45 dark:bg-red-500/20 dark:text-red-200`;
    }
  }

  getStatusText(status: string): string {
    switch (status?.toLowerCase()) {
      case 'issued':
      case 'generated':
      case 'dispatched':
        return 'Valid';
      case 'revoked':
        return 'Revoked';
      case 'expired':
        return 'Expired';
      default:
        return 'Invalid';
    }
  }

  formatDate(date: string): string {
    return this.api.formatDate(date) || 'N/A';
  }
}
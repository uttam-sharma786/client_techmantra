
import { Component, OnInit, inject, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { Subscription } from 'rxjs';
import { ERROR_MESSAGES, SUCCESS_MESSAGES, SEO_CONFIG } from '../../core/constants';
import { RegistrationForm } from '../../core/models';
import { BrandingService } from '../../core/services/branding.service';
import { UI } from '../../shared/ui';

@Component({
  selector: 'app-registration',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './registration.component.html'
})
export class RegistrationComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  private apiService = inject(ApiService);
  private route = inject(ActivatedRoute);
  readonly ui = UI;
  private subscriptions = new Subscription();
  private feedbackTimeout: ReturnType<typeof setTimeout> | null = null;

  readonly branding = inject(BrandingService);
  readonly siteName = this.branding.siteName;

  form: RegistrationForm = {
    name: '',
    email: '',
    phone: '',
    course: '',
    mode: '',
    qualification: '',
    message: ''
  };

  termsAccepted = false;
  isSubmitting = signal(false);
  formMessage = signal('');
  formSuccess = signal(false);
  studentCount = signal<string>('');
  courseOptions = signal<{ value: string; label: string }[]>([]);
  trustBadges = signal<string[]>([]);

  ngOnInit() {
    this.seoService.setupPage({
      title: SEO_CONFIG.PAGES.REGISTRATION.TITLE,
      description: SEO_CONFIG.PAGES.REGISTRATION.DESCRIPTION,
      keywords: SEO_CONFIG.PAGES.REGISTRATION.KEYWORDS,
      breadcrumbs: [{ name: 'Registration' }],
      speakable: true
    });

    this.subscriptions.add(
      this.apiService.getCmsStats().subscribe((stats) => {
        const studentStat = stats.find((s) => /student|learner/i.test(s.label));
        if (studentStat) this.studentCount.set(studentStat.value);
      })
    );
    this.subscriptions.add(
      this.apiService.getCmsTrustBadges(3).subscribe((badges) => this.trustBadges.set(badges))
    );

    this.subscriptions.add(
      this.apiService.getPublicCatalogCourses().subscribe({
        next: (courses) => {
          this.courseOptions.set(
            courses
              .filter(c => !!c.slug && !!c.title)
              .map(c => ({ value: c.slug, label: c.title }))
          );
        },
      })
    );

    this.subscriptions.add(
      this.seoService
        .setupPageFromCmsPage('registration', { breadcrumbs: [{ name: 'Registration' }], speakable: true })
        .subscribe()
    );

    // Pre-fill course from query params
    this.subscriptions.add(
      this.route.queryParams.subscribe(params => {
        if (params['course']) {
          this.form.course = params['course'];
        }
      })
    );
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
    if (this.feedbackTimeout) {
      clearTimeout(this.feedbackTimeout);
      this.feedbackTimeout = null;
    }
  }

  submitForm() {
    if (!this.form.name || !this.form.email || !this.form.phone || !this.form.course) {
      this.formSuccess.set(false);
      this.formMessage.set(ERROR_MESSAGES.REQUIRED_FIELDS);
      return;
    }

    if (!this.termsAccepted) {
      this.formSuccess.set(false);
      this.formMessage.set(ERROR_MESSAGES.TERMS_NOT_ACCEPTED);
      return;
    }

    this.isSubmitting.set(true);
    this.formMessage.set('');

    // Parse name into first and last name
    const nameParts = this.form.name.trim().split(/\s+/);
    const firstName = nameParts[0] || '';
    const lastName = nameParts.slice(1).join(' ') || '';

    const leadPayload = {
      personalInfo: {
        firstName: firstName,
        lastName: lastName,
        email: this.form.email,
        phone: this.form.phone
      },
      academicInfo: {
        currentEducation: this.form.qualification || 'Not specified',
        preferredCourse: this.form.course // Add the selected course
      },
      source: 'website',
      sourceDetail: 'Registration Form',
      summary: `Course: ${this.form.course}, Training Mode: ${this.form.mode || 'Not specified'}${this.form.message ? `, Message: ${this.form.message}` : ''}`,
      remarks: `Registration form submission for ${this.form.course}`,
      priority: 'medium',
      status: 'new'
    };

    this.subscriptions.add(
      this.apiService.create<any>('/leads/public', leadPayload).subscribe({
        next: (response: any) => {
          this.isSubmitting.set(false);
          this.formSuccess.set(true);
          this.formMessage.set(SUCCESS_MESSAGES.REGISTRATION_SUBMITTED);
          
          this.form = { name: '', email: '', phone: '', course: '', mode: '', qualification: '', message: '' };
          this.termsAccepted = false;

          this.feedbackTimeout = setTimeout(() => {
            this.formMessage.set('');
            this.feedbackTimeout = null;
          }, 5000);
        },
        error: (error: any) => {
          this.isSubmitting.set(false);
          this.formSuccess.set(false);
          const errorMessage = error?.error?.message || ERROR_MESSAGES.FORM_SUBMISSION_FAILED;
          this.formMessage.set(errorMessage);
        }
      })
    );
  }
}


import { Component, OnInit, inject, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SeoService } from '../../core/services/seo.service';
import { ApiService } from '../../core/services/api.service';
import { Subscription } from 'rxjs';
import { ERROR_MESSAGES, SUCCESS_MESSAGES, SEO_CONFIG } from '../../core/constants';
import { ContactForm } from '../../core/models';
import { SectionHeaderComponent, UI } from '../../shared/ui';
import { BrandingService } from '../../core/services/branding.service';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, SectionHeaderComponent],
  templateUrl: './contact.component.html'
})
export class ContactComponent implements OnInit, OnDestroy {
  private seoService = inject(SeoService);
  private apiService = inject(ApiService);
  readonly branding = inject(BrandingService);
  private subscriptions = new Subscription();
  private feedbackTimeout: ReturnType<typeof setTimeout> | null = null;
  readonly ui = UI;

  form: ContactForm = {
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: ''
  };

  isSubmitting = signal(false);
  formMessage = signal('');
  formSuccess = signal(false);
  openFaq = signal<number | null>(null);

  ngOnInit() {
    this.loadContactPage();
    this.seoService.setContactPageSchema();

    this.loadFaqSchema();
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
    if (this.feedbackTimeout) {
      clearTimeout(this.feedbackTimeout);
      this.feedbackTimeout = null;
    }
  }

  /**
   * Load page content and SEO from CMS
   */
  loadContactPage() {
    this.subscriptions.add(
      this.seoService
        .setupPageFromCmsPage('contact', {
          breadcrumbs: (page) => [{ name: page.title || 'Contact' }],
          speakable: true,
          fallback: {
            title: SEO_CONFIG.PAGES.CONTACT.TITLE,
            description: SEO_CONFIG.PAGES.CONTACT.DESCRIPTION,
            keywords: SEO_CONFIG.PAGES.CONTACT.KEYWORDS,
            breadcrumbs: [{ name: 'Contact Us' }],
            speakable: true,
          },
        })
        .subscribe()
    );
  }

  /** FAQ JSON-LD schema only — template has no FAQ accordion. */
  private loadFaqSchema() {
    this.subscriptions.add(
      this.apiService.getAllActiveFaqs().subscribe({
        next: (faqData) => {
          if (faqData.length > 0) {
            this.seoService.setFAQSchema(
              faqData.slice(0, 5).map((faq: any) => ({
                question: faq.question,
                answer: faq.answer
              }))
            );
          }
        },
        error: () => {}
      })
    );
  }

  submitForm() {
    if (!this.form.name || !this.form.email || !this.form.phone || !this.form.message) {
      this.formSuccess.set(false);
      this.formMessage.set(ERROR_MESSAGES.REQUIRED_FIELDS);
      return;
    }

    this.isSubmitting.set(true);
    this.formMessage.set('');

    const leadPayload = {
      personalInfo: {
        firstName: this.form.name.split(' ')[0] || this.form.name,
        lastName: this.form.name.split(' ').slice(1).join(' ') || '',
        email: this.form.email,
        phone: this.form.phone,
      },
      source: 'website',
      sourceDetail: 'Contact Form',
      status: 'new',
      priority: 'medium',
      notes: [
        {
          content: `Subject: ${this.form.subject || 'Contact Form Inquiry'}\n\nMessage: ${this.form.message}`,
          createdAt: new Date()
        }
      ]
    };

    this.subscriptions.add(
      this.apiService.create<any>('/leads/public', leadPayload).subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.formSuccess.set(true);
          this.formMessage.set(SUCCESS_MESSAGES.CONTACT_SUBMITTED);
          
          this.form = { name: '', email: '', phone: '', subject: '', message: '' };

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

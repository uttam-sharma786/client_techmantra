import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  input,
  output,
  OnInit,
  DestroyRef,
  computed,
  effect,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { ModalComponent, UI } from '../../ui';
import { EDUCATION_LEVEL_OPTIONS } from '../../../core/constants';
import {
  WORKSHOP_EXPERIENCE_OPTIONS,
  WORKSHOP_OCCUPATION_OPTIONS,
} from '../../../core/utils/workshop.util';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

/**
 * Lead form modal — course enquiries and workshop registrations.
 */
@Component({
  selector: 'app-lead-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lead-form.component.html',
})
export class LeadFormComponent implements OnInit {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private destroyRef = inject(DestroyRef);

  readonly courseTitle = input<string>('');
  readonly courseSlug = input<string>('');
  readonly workshopId = input<string>('');
  readonly workshopVenue = input<string>('');
  readonly workshopDateRange = input<string>('');
  readonly workshopMode = input<string>('');
  readonly workshopFee = input<string>('');
  readonly workshopTrainer = input<string>('');
  readonly source = input<string>('website-lead-form');
  readonly isOpen = input<boolean>(false);
  /** 'apply' = full form, 'download' = only email + phone required */
  readonly purpose = input<'apply' | 'download'>('apply');
  /** Enquiry context — drives title/button copy and field set ('course' default keeps legacy behavior). */
  readonly context = input<'course' | 'service' | 'enquiry'>('course');

  readonly closed = output<void>();
  readonly submitted = output<void>();

  readonly ui = UI;
  readonly occupationOptions = [...WORKSHOP_OCCUPATION_OPTIONS];
  readonly experienceOptions = [...WORKSHOP_EXPERIENCE_OPTIONS];

  readonly lblCls =
    'mb-1 block text-[10px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300';
  readonly inputCls =
    'w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-[13px] text-neutral-800 placeholder:text-neutral-400 transition focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20 dark:border-white/10 dark:bg-white/5 dark:text-neutral-100';
  readonly selectCls =
    'w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-[13px] text-neutral-800 transition focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20 dark:border-white/10 dark:bg-neutral-900 dark:text-neutral-100 dark:[color-scheme:dark] [&>option]:bg-white [&>option]:text-neutral-800 dark:[&>option]:bg-neutral-900 dark:[&>option]:text-neutral-100 cursor-pointer';

  readonly isSubmitting = signal(false);
  readonly isSuccess = signal(false);
  readonly errorMessage = signal('');
  readonly educationOptions = signal<string[]>([]);

  readonly isWorkshopForm = computed(() => !!this.workshopId());
  readonly isServiceForm = computed(() => this.context() === 'service' && !this.isWorkshopForm());

  /** True when only email + phone are needed (curriculum download). */
  readonly isDownloadMode = computed(() => this.purpose() === 'download');

  readonly modalTitle = computed(() => {
    if (this.isDownloadMode()) return 'Download Curriculum';
    const t = this.courseTitle();
    if (t && this.isWorkshopForm()) return 'Register for workshop';
    if (t && this.isServiceForm()) return `Request a quote — ${t}`;
    if (t) return this.context() === 'enquiry' ? t : 'Apply for ' + t;
    return this.isServiceForm() ? 'Request a quote' : 'Get started today';
  });

  readonly modalSubtitle = computed(() => {
    if (this.isDownloadMode())
      return 'Share your name, email & mobile number to download the curriculum.';
    if (this.isWorkshopForm())
      return 'Share your details to reserve your seat. Our team will confirm shortly.';
    if (this.isServiceForm())
      return 'Tell us what you need and our team will get back with a quote.';
    return 'Fill in your details and our counsellor will reach out to you.';
  });

  readonly successMessage = computed(() => {
    if (this.isDownloadMode())
      return 'Your curriculum download has started. Our counsellor will reach out with more details.';
    return this.isWorkshopForm()
      ? 'Your workshop registration has been submitted. We will contact you shortly with seat confirmation and joining details.'
      : this.isServiceForm()
        ? 'Your enquiry has been submitted. Our team will reach out within 24 hours with a quote.'
        : 'Your application has been submitted. Our team will reach out within 24 hours.';
  });

  readonly submitLabel = computed(() => {
    if (this.isDownloadMode()) return 'Download Curriculum';
    if (this.isWorkshopForm()) return 'Register Now';
    if (this.isServiceForm()) return 'Send Enquiry';
    if (this.context() === 'enquiry') return 'Send Enquiry';
    if (this.courseTitle()) return 'Apply Now';
    return 'Submit Enquiry';
  });

  /** Label for the context entity shown read-only in the form. */
  readonly contextLabel = computed(() =>
    this.isWorkshopForm() ? 'Workshop' : this.isServiceForm() ? 'Service' : 'Course',
  );

  readonly leadForm = this.fb.group({
    firstName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.pattern(/^[\+]?[\d\s\-]{10,15}$/)]],
    whatsapp: [''],
    city: [''],
    organization: [''],
    occupation: [''],
    experienceLevel: [''],
    currentEducation: [''],
    message: [''],
    couponCode: ['', [Validators.maxLength(50)]],
  });

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.configureValidators();
      }
    });
  }

  ngOnInit() {
    this.loadEducationOptions();
    this.configureValidators();
  }

  private loadEducationOptions() {
    this.educationOptions.set([...EDUCATION_LEVEL_OPTIONS]);
  }

  private configureValidators() {
    const isWorkshop = this.isWorkshopForm();
    const isDownload = this.isDownloadMode();
    const phonePattern = Validators.pattern(/^[\+]?[\d\s\-]{10,15}$/);

    // Backend /leads/public requires firstName + phone + source (source auto-set).
    // firstName & phone required in BOTH apply and download modes.
    // Service enquiries are B2B — education is not applicable.
    this.leadForm.get('firstName')?.setValidators([Validators.required, Validators.minLength(2)]);
    this.leadForm.get('currentEducation')?.setValidators(
      isWorkshop || isDownload || this.isServiceForm() ? [] : [Validators.required],
    );
    this.leadForm.get('occupation')?.setValidators(isWorkshop && !isDownload ? [Validators.required] : []);
    this.leadForm.get('experienceLevel')?.setValidators(isWorkshop && !isDownload ? [Validators.required] : []);
    this.leadForm.get('city')?.setValidators(isWorkshop && !isDownload ? [Validators.required, Validators.minLength(2)] : []);

    const whatsapp = this.leadForm.get('whatsapp');
    whatsapp?.setValidators([]);
    whatsapp?.updateValueAndValidity({ emitEvent: false });

    this.leadForm.get('phone')?.setValidators([Validators.required, phonePattern]);
    ['firstName', 'currentEducation', 'occupation', 'experienceLevel', 'city'].forEach((key) =>
      this.leadForm.get(key)?.updateValueAndValidity({ emitEvent: false }),
    );
  }

  close() {
    this.isSuccess.set(false);
    this.errorMessage.set('');
    this.leadForm.reset();
    this.configureValidators();
    this.closed.emit();
  }

  onSubmit() {
    if (this.leadForm.invalid) {
      this.leadForm.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    const formValue = this.leadForm.value;
    const title = this.courseTitle();
    const slug = this.courseSlug();
    const wId = this.workshopId();
    const isWorkshop = !!wId;
    const isDownload = this.isDownloadMode();

    // Download mode: minimal payload — firstName + email + phone (backend requires these + source).
    if (isDownload) {
      const downloadPayload = {
        personalInfo: {
          firstName: formValue.firstName,
          email: formValue.email,
          phone: formValue.phone,
        },
        academicInfo: { preferredCourse: title },
        source: 'curriculum-download',
        sourceDetail: title ? `Curriculum download: ${title}` : 'Curriculum download',
        summary: '',
        remarks: title ? `Downloaded curriculum: ${title} (${slug})` : '',
      };
      this.api.post<unknown>('/leads/public', downloadPayload).pipe(
        takeUntilDestroyed(this.destroyRef),
      ).subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.isSuccess.set(true);
          this.submitted.emit();
          this.leadForm.reset();
          this.configureValidators();
        },
        error: (err) => {
          this.isSubmitting.set(false);
          this.errorMessage.set(
            err?.error?.message || 'Something went wrong. Please try again.',
          );
        },
      });
      return;
    }

    const payload: Record<string, unknown> & {
      stream?: string;
      workshopId?: string;
      workshopSlug?: string;
      workshopTitle?: string;
      metadata?: Record<string, unknown>;
    } = {
      personalInfo: {
        firstName: formValue.firstName,
        email: formValue.email,
        phone: formValue.phone,
        ...(formValue.whatsapp ? { alternatePhone: formValue.whatsapp } : {}),
        ...(isWorkshop && formValue.city
          ? { currentAddress: { city: formValue.city, country: 'India' } }
          : {}),
      },
      academicInfo: {
        ...(formValue.currentEducation ? { currentEducation: formValue.currentEducation } : {}),
        ...(formValue.organization ? { institution: formValue.organization } : {}),
        preferredCourse: title,
      },
      source: this.source(),
      sourceDetail: title
        ? isWorkshop
          ? `Workshop registration: ${title}`
          : this.isServiceForm()
            ? `Service enquiry: ${title}`
            : `Applied for: ${title}`
        : 'Website lead form',
      summary: formValue.message || '',
      ...(formValue.couponCode?.trim()
        ? { couponCode: formValue.couponCode.trim().toUpperCase() }
        : {}),
      remarks: title
        ? isWorkshop
          ? `Workshop application: ${title} (${slug})`
          : `Interested in: ${title} (${slug})`
        : '',
    };

    if (isWorkshop) {
      payload.stream = formValue.occupation || undefined;
      payload.workshopId = wId;
      payload.workshopSlug = slug;
      payload.workshopTitle = title;
      payload.metadata = {
        workshopId: wId,
        workshopSlug: slug,
        workshopTitle: title,
        workshopVenue: this.workshopVenue() || undefined,
        workshopDateRange: this.workshopDateRange() || undefined,
        workshopMode: this.workshopMode() || undefined,
        workshopFee: this.workshopFee() || undefined,
        workshopTrainer: this.workshopTrainer() || undefined,
        occupation: formValue.occupation,
        experienceLevel: formValue.experienceLevel,
        city: formValue.city,
        organization: formValue.organization || undefined,
        qualification: formValue.currentEducation || undefined,
      };
    }

    this.api.post<unknown>('/leads/public', payload).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.isSuccess.set(true);
        this.submitted.emit();
        this.leadForm.reset();
        this.configureValidators();
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(
          err?.error?.message || 'Something went wrong. Please try again or call us directly.',
        );
      },
    });
  }
}

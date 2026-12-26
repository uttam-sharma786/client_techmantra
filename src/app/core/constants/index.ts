/**
 * Application Constants - Consolidated
 * Centralized configuration for the entire website application
 * Customer-facing names and SEO defaults come from `environments/*` and runtime
 * `BrandingService` (GET /institutes/public/branding); avoid hardcoded vendor strings here.
 */

import { environment } from '../../../environments/environment';

const site = environment.siteName;
// ============================================================================
// CATEGORY CONFIGURATION
// ============================================================================

export const CATEGORY_SLUGS = {
  SERVICES: 'services',
  SERVICES_BANNER: 'services-banner',
  COURSES: 'courses',
  WORKSHOPS: 'workshops',
  BLOG: 'blog',
  HOME: 'home',
  BANNER: 'banner',
  PARTNERS: 'partners',
  INDUSTRY: 'industry',
  TEAM: 'team',
  CAREER: 'career',
  /** Content-card sections — CMS-driven (cards + headers from category). */
  WHY_US: 'why-us',
  FOUNDATION: 'foundation',
  CORE_VALUES: 'core-values',
  /** Stat figures (value + label pages) shown in hero stat rows and footer copy. */
  STATS: 'stats',
  /** Trust-badge chips on registration/hero surfaces. */
  TRUST_BADGES: 'trust-badges',
  /** Technology icons in the home hero logo strip. */
  TECH_STACK: 'tech-stack',
} as const;

// ============================================================================
// API CONFIGURATION
// ============================================================================

export const API_CONFIG = {
  /** Standard max list payload to keep pages fast */
  MAX_PAGE_LIMIT: 200,

  // Component-specific Limits
  HEADER_MENU_LIMIT: 200,
  /** Public categories for nav/home — large enough for full CMS tree per institute */
  HEADER_CATEGORIES_LIMIT: 200,
  HEADER_MAX_SERVICES: 8,
  HEADER_MAX_SUBCATEGORY_ITEMS: 6,
  FOOTER_SERVICES_LIMIT: 50,
  /** Latest blog posts shown in the footer list. */
  FOOTER_BLOGS_LIMIT: 4,
  WORKSHOPS_PER_PAGE: 6,
  /** Home hero carousel — all CMS banners in category `banner`. */
  HOME_BANNERS_LIMIT: 20,
  GALLERY_PER_PAGE: 12,
  HOME_TESTIMONIALS_LIMIT: 32,
  HOME_FAQS_LIMIT: 6,
} as const;

// ============================================================================
// ROUTES
// ============================================================================

export const ROUTES = {
  HOME: '/',
  ABOUT: '/about',
  COURSES: '/courses',
  SERVICES: '/services',
  CAREER: '/career',
  WORKSHOPS: '/workshops',
  CONTACT: '/contact',
  BLOG: '/blog',
  FAQ: '/faq',
  GALLERY: '/gallery',
  TESTIMONIALS: '/testimonials',
  PRIVACY: '/privacy',
  TERMS: '/terms',
} as const;

// ============================================================================
// NAVIGATION ICONS
// ============================================================================

export const NAV_ICONS = {
  HOME: 'fas fa-home',
  COURSES: 'fas fa-graduation-cap',
  SERVICES: 'fas fa-concierge-bell',
  WORKSHOPS: 'fas fa-chalkboard-user',
  CONTACT: 'fas fa-envelope',
  VIEW_ALL: 'fas fa-th-list',
} as const;

// ============================================================================
// STATUS VALUES
// ============================================================================

export const STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  DRAFT: 'draft',
  PENDING: 'pending',
  COMPLETED: 'completed',
} as const;

/** UI fallbacks when CMS / API has no value yet */
/** Optional hero background video. Empty = use CMS banner images from category `banner`. */
export const HOME_HERO_BACKGROUND_VIDEO = '';

/** Static education levels for lead form select options. */
export const EDUCATION_LEVEL_OPTIONS = [
  '10th Pass',
  '12th Pass',
  'Diploma',
  'Graduate',
  'Post Graduate',
  'Working Professional',
] as const;

// ============================================================================
// ERROR MESSAGES
// ============================================================================

export const ERROR_MESSAGES = {
  REQUIRED_FIELDS: 'Please fill in all required fields.',
  TERMS_NOT_ACCEPTED: 'Please accept the terms and conditions.',
  FORM_SUBMISSION_FAILED: 'Failed to submit form. Please try again.',
  
  GENERIC: {
    UNKNOWN: 'An unknown error occurred',
    NETWORK: 'Network error. Please check your connection.',
    TIMEOUT: 'Request timed out. Please try again.',
    SERVER: 'Server error. Please try again later.',
    NOT_FOUND: 'Resource not found',
  },
  
  FORM: {
    REQUIRED: 'This field is required',
    INVALID_EMAIL: 'Please enter a valid email address',
    INVALID_PHONE: 'Please enter a valid 10-digit phone number',
    MIN_LENGTH: (min: number) => `Minimum ${min} characters required`,
    MAX_LENGTH: (max: number) => `Maximum ${max} characters allowed`,
    INVALID_FORMAT: 'Invalid format',
  },
  
  API: {
    FETCH_FAILED: 'Failed to load data',
    SUBMIT_FAILED: 'Failed to submit. Please try again.',
    UPLOAD_FAILED: 'File upload failed',
  },
  
  COURSE: {
    NOT_FOUND: 'Course not found',
    LOAD_FAILED: 'Failed to load course details',
  },
} as const;

// ============================================================================
// SUCCESS MESSAGES
// ============================================================================

export const SUCCESS_MESSAGES = {
  CONTACT_SUBMITTED: 'Thank you! Your message has been sent successfully. We\'ll get back to you within 24 hours.',
  REGISTRATION_SUBMITTED: 'Thank you for registering! Our team will contact you within 24 hours to schedule your free demo class.',
  
  FORM: {
    SUBMITTED: 'Form submitted successfully!',
    ENQUIRY_SENT: 'Thank you! Your enquiry has been submitted. We will contact you soon.',
    REGISTRATION_SUCCESS: 'Registration successful!',
    NEWSLETTER_SUBSCRIBED: 'Thank you for subscribing!',
  },
  
  GENERIC: {
    SUCCESS: 'Operation completed successfully',
    SAVED: 'Data saved successfully',
  },
} as const;

// ============================================================================
// PAGINATION CONFIGURATION
// ============================================================================

export const PAGINATION_CONFIG = {
  DEFAULT_PAGE_SIZE: 12,
  SHORT_COURSES_PAGE_SIZE: 6,
  COURSES_PAGE_SIZE: 25,
  MAX_VISIBLE_PAGES: 7,
} as const;

/** Carousel autoplay timings — single source for all rotating UI. */
export const CAROUSEL_CONFIG = {
  BANNER_AUTOPLAY_MS: 3500,
  LOGO_STRIP_AUTOPLAY_MS: 3200,
  /** Swipe distance (px) that triggers prev/next on touch. */
  SWIPE_THRESHOLD_PX: 40,
} as const;

// ============================================================================
// PAGINATION TYPES
// ============================================================================

export interface PaginationInfo {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startIndex: number;
  endIndex: number;
}

/** Timed lead / enquiry modal — one auto-show per browser session (standard delay ~8s). */
export const LEAD_POPUP_CONFIG = {
  AUTO_OPEN_DELAY_MS: 8000,
  SESSION_STORAGE_KEY: 'tm_lead_popup_session_seen',
} as const;

// ============================================================================
// SEO & META CONFIGURATION
// ============================================================================

const seoKeywordsList = environment.seo.defaultKeywords
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** SEO defaults align with `environment` until per-page or API branding overrides apply. */
export const SEO_CONFIG = {
  DEFAULT_TITLE: environment.seo.defaultTitle,
  DEFAULT_DESCRIPTION: environment.siteDescription,
  DEFAULT_KEYWORDS: seoKeywordsList.length ? seoKeywordsList : ['professional training', 'certification courses'],
  SITE_NAME: site,
  TWITTER_HANDLE: environment.seo.twitterSite,
  FACEBOOK_APP_ID: '',

  PAGES: {
    HOME: {
      TITLE: environment.seo.defaultTitle,
      DESCRIPTION: `${site} — ${environment.siteDescription}`,
      KEYWORDS: environment.seo.defaultKeywords,
    },
    COURSES: {
      TITLE: 'AI, Full Stack, VFX, Web & Engineering Courses',
      DESCRIPTION: `Browse professional programs — online and classroom at ${site}.`,
      KEYWORDS: `courses, training, certification, ${site}`,
    },
    ABOUT: {
      TITLE: `About ${site}`,
      DESCRIPTION:
        'Learn who we are: an institute blending AI, software development, VFX, and engineering/CAD training with industry-aligned labs and career guidance.',
      KEYWORDS: `about, training institute, academy, ${site}`,
    },
    SERVICES: {
      TITLE: 'Design, CAD & Technical Consultancy Services',
      DESCRIPTION: `Mechanical and architectural CAD, drafting, 3D visualization, and design consultancy from ${site}.`,
      KEYWORDS: `CAD services, design consultancy, ${site}`,
    },
    BLOG: {
      TITLE: 'Blog — AI, Development, VFX & Engineering Insights',
      DESCRIPTION: `Articles on careers, development, VFX workflows, and placement advice from ${site} trainers.`,
      KEYWORDS: `blog, careers, tutorials, ${site}`,
    },
    WORKSHOPS: {
      TITLE: 'Workshops & Training Events',
      DESCRIPTION: `Hands-on workshops, bootcamps, and instructor-led events at ${site}. Browse schedules and register online.`,
      KEYWORDS: `workshops, training events, bootcamp, register, ${site}`,
    },
    CONTACT: {
      TITLE: `Contact ${site}`,
      DESCRIPTION: `Course enquiries and services: ${environment.contact.phone[0] || 'phone on file'}, ${environment.contact.email}. ${environment.contact.address}`,
      KEYWORDS: `contact, enquiry, ${site}, ${environment.contact.email}`,
    },
    GALLERY: {
      TITLE: 'Campus Gallery — Labs, Events & Student Work',
      DESCRIPTION: `Photos from ${site} campus, workshops, and student projects.`,
      KEYWORDS: `gallery, campus, student work, ${site}`,
    },
    TESTIMONIALS: {
      TITLE: 'Student Reviews — Programs & Outcomes',
      DESCRIPTION: `Ratings and stories from learners — placement-focused training at ${site}.`,
      KEYWORDS: `reviews, testimonials, ${site}`,
    },
    REGISTRATION: {
      TITLE: 'Enroll — Professional Programs',
      DESCRIPTION: `Register for the next batch — ask for a free demo at ${site}.`,
      KEYWORDS: `registration, enroll, ${site}`,
    },
    FAQ: {
      TITLE: 'FAQs — Fees, Batches, Certificates & Placement',
      DESCRIPTION: `Answers about courses, fees, certificates, and placement support at ${site}.`,
      KEYWORDS: `FAQ, fees, placement, ${site}`,
    },
    NOT_FOUND: {
      TITLE: 'Page Not Found',
      DESCRIPTION: `This URL is missing. Return home or browse courses at ${site}.`,
    },
  },
};

const contactPhone = environment.contact.phone[0] || '';
const contactEmail = environment.contact.email;

/** Minimum FAQPage JSON-LD when API returns no rows — uses environment contact/site only. */
export const FAQ_SCHEMA_FALLBACK: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: `Does ${site} offer AI and machine learning courses?`,
    answer: `Yes. We run industry-aligned AI and machine learning programs. Contact us at ${contactEmail}${contactPhone ? ` or ${contactPhone}` : ''} for the latest syllabus and batch dates.`,
  },
  {
    question: 'Do you teach full stack web development?',
    answer:
      'Yes. Our full stack and web development tracks cover front-end and back-end technologies with hands-on projects. Mode may be classroom, online, or hybrid depending on the program.',
  },
  {
    question: 'Is VFX and animation training available?',
    answer:
      'Yes. We offer VFX and animation-oriented training aligned with production workflows. Reach out for module details and portfolio expectations.',
  },
  {
    question: 'What CAD and engineering programs do you offer?',
    answer:
      'We provide CAD and mechanical/engineering design training (e.g. AutoCAD, SolidWorks and related tracks) plus consultancy-style project exposure where applicable.',
  },
  {
    question: `How can I contact ${site}?`,
    answer: `${contactPhone ? `Call ${contactPhone}` : 'Reach out'}${contactEmail ? `${contactPhone ? ' or ' : ''}email ${contactEmail}` : ''}. ${environment.contact.address}`,
  },
  {
    question: 'Do you provide placement support?',
    answer:
      'We focus on employability through projects, mentorship, and placement assistance. Specific outcomes depend on the learner and market conditions; our team guides CV prep and interviews.',
  },
];


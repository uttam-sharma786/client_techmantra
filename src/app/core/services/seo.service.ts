/**
 * Advanced Centralized SEO Service
 * Supports multiple JSON-LD schemas per page, all Google rich result types,
 * dynamic canonical URLs, breadcrumb generation, Open Graph, Twitter Cards,
 * and automatic cleanup on route change.
 *
 * **Single source of truth — Organization + WebSite JSON-LD**
 * These graphs come from `GET /institutes/public/branding` (`payload.jsonLd`), built on the server in
 * `buildPublicBrandingPayload`: either **admin overrides**
 * (`branding.organizationSchemaJson`, `branding.websiteSchemaJson` in Admin) or **auto-generated**
 * from institute name, contact, address, logo, social, and `publicSiteUrl`. The site re-injects them
 * on every navigation (after clearing page-specific JSON-LD) via `applyGlobalInstituteJsonLdFromBranding()`.
 * Page components should only add *additional* types (Course, Article, FAQPage, etc.).
 *
 * Supported Schema Types:
 * WebSite, WebPage, Organization, EducationalOrganization, LocalBusiness,
 * BreadcrumbList, Course, Article, FAQPage, Service, Product, Review,
 * AggregateRating, HowTo, Speakable, ItemList, ImageGallery, ContactPage,
 * AboutPage, VideoObject, Event, OfferCatalog, SearchAction
 */

import { Injectable, inject, OnDestroy } from '@angular/core';
import { BrandingService } from './branding.service';
import { Meta, Title } from '@angular/platform-browser';
import { DOCUMENT } from '@angular/common';
import { Router, NavigationStart } from '@angular/router';
import { Observable, Subscription, filter, of } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiService } from './api.service';
import type { PageItem } from '../models';

// ============================================================================
// INTERFACES
// ============================================================================

export interface SeoConfig {
  title?: string;
  description?: string;
  keywords?: string;
  image?: string;
  url?: string;
  type?: string;
  noIndex?: boolean;
  article?: {
    publishedTime?: string;
    modifiedTime?: string;
    author?: string;
    section?: string;
    tags?: string[];
  };
}

export interface BreadcrumbItem {
  name: string;
  url?: string;
}

export interface CourseSchemaConfig {
  name: string;
  description: string;
  url?: string;
  image?: string;
  price?: string;
  duration?: string;
  mode?: string[];
  level?: string;
  provider?: string;
  rating?: number;
  reviewCount?: number;
  curriculum?: { title: string; topics: string[] }[];
  highlights?: string[];
  prerequisites?: string[];
}

export interface ArticleSchemaConfig {
  headline: string;
  description: string;
  image: string;
  url?: string;
  datePublished: string;
  dateModified?: string;
  author?: string;
  tags?: string[];
  wordCount?: number;
}

export interface ServiceSchemaConfig {
  name: string;
  description: string;
  url?: string;
  image?: string;
  price?: string;
  areaServed?: string;
  features?: string[];
  industries?: string[];
}

export interface FAQSchemaItem {
  question: string;
  answer: string;
}

export interface ReviewSchemaConfig {
  name?: string;
  ratingValue: number;
  reviewCount: number;
  bestRating?: number;
  reviews?: {
    author: string;
    ratingValue: number;
    reviewBody: string;
    datePublished?: string;
  }[];
}

export interface HowToSchemaConfig {
  name: string;
  description: string;
  steps: { name: string; text: string; image?: string }[];
  totalTime?: string;
  image?: string;
}

export interface ItemListSchemaConfig {
  name: string;
  description?: string;
  items: {
    name: string;
    url: string;
    image?: string;
    description?: string;
    position?: number;
  }[];
}

export interface JobPostingSchemaConfig {
  title: string;
  description: string;
  url: string;
  datePosted?: string;
  employmentType?: string;
  jobLocation?: string;
}

export interface CollectionPageSchemaConfig {
  name: string;
  description: string;
  url?: string;
  numberOfItems?: number;
}

// ============================================================================
// SEO SERVICE
// ============================================================================

@Injectable({
  providedIn: 'root'
})
export class SeoService implements OnDestroy {
  private meta = inject(Meta);
  private titleService = inject(Title);
  private document = inject(DOCUMENT);
  private router = inject(Router);
  private branding = inject(BrandingService);
  private api = inject(ApiService);
  private routerSub: Subscription;

  /** Canonical origin for URLs — from institute branding when configured. */
  private siteOrigin(): string {
    return this.branding.publicSiteUrl();
  }

  private get siteName(): string {
    return this.branding.siteName();
  }

  private get siteDescription(): string {
    return this.branding.siteDescription();
  }

  private get defaultTitle(): string {
    return this.branding.defaultTitle();
  }

  private get defaultDescription(): string {
    return this.branding.defaultDescription();
  }

  private get defaultKeywords(): string {
    return this.branding.defaultKeywords();
  }

  private getContact(): typeof environment.contact {
    const phone = this.branding.primaryPhone();
    const email = this.branding.primaryEmail();
    return {
      ...environment.contact,
      email: email || environment.contact.email,
      phone: phone ? [phone] : environment.contact.phone,
    };
  }

  private getSocial(): typeof environment.social {
    return this.branding.social();
  }

  // Schema ID prefix for managing multiple JSON-LD scripts
  private readonly SCHEMA_PREFIX = 'seo-jsonld-';

  constructor() {
    // Clear JSON-LD before the next route activates so page ngOnInit runs after a clean slate.
    // (Using NavigationEnd previously could run after child init and wipe schemas the page just set.)
    this.routerSub = this.router.events.pipe(
      filter((event): event is NavigationStart => event instanceof NavigationStart)
    ).subscribe(() => {
      this.clearAllSchemas();
      this.removeCanonicalUrl();
      // Institute-wide graphs always from branding API (admin override or server-generated).
      this.applyGlobalInstituteJsonLdFromBranding();
    });
  }

  ngOnDestroy(): void {
    this.routerSub?.unsubscribe();
  }

  // ==========================================================================
  // META TAGS
  // ==========================================================================

  /**
   * Update all page meta tags (title, description, OG, Twitter, canonical)
   */
  updateMeta(config: SeoConfig): void {
    const fullTitle = config.title
      ? `${config.title} | ${this.siteName}`
      : this.defaultTitle;

    const description = config.description || this.defaultDescription;
    const keywords = config.keywords || this.defaultKeywords;
    const pageUrl = config.url || this.getCanonicalPath();
    const image = config.image;
    const ogType = config.type || 'website';

    // Title
    this.titleService.setTitle(fullTitle);

    const p = this.branding.payload();
    const defaultRobots =
      (p?.defaultRobots || '').trim() ||
      'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

    // Standard meta
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ name: 'keywords', content: keywords });

    // Robots (defaults from institute branding when set)
    this.meta.updateTag({
      name: 'robots',
      content: config.noIndex ? 'noindex, nofollow' : defaultRobots,
    });

    // Open Graph
    this.meta.updateTag({ property: 'og:title', content: fullTitle });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: pageUrl });
    this.meta.updateTag({ property: 'og:type', content: ogType });
    if (image) {
      this.meta.updateTag({ property: 'og:image', content: image });
      this.meta.updateTag({ property: 'og:image:width', content: '1200' });
      this.meta.updateTag({ property: 'og:image:height', content: '630' });
    }
    this.meta.updateTag({ property: 'og:site_name', content: this.siteName });
    this.meta.updateTag({ property: 'og:locale', content: (p?.ogLocale || 'en_IN').trim() });

    // Article-specific OG tags
    if (config.article) {
      if (config.article.publishedTime) {
        this.meta.updateTag({ property: 'article:published_time', content: config.article.publishedTime });
      }
      if (config.article.modifiedTime) {
        this.meta.updateTag({ property: 'article:modified_time', content: config.article.modifiedTime });
      }
      if (config.article.author) {
        this.meta.updateTag({ property: 'article:author', content: config.article.author });
      }
      if (config.article.section) {
        this.meta.updateTag({ property: 'article:section', content: config.article.section });
      }
    }

    // Twitter Card
    this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    const twSite = this.branding.twitterSite().trim();
    if (twSite) {
      this.meta.updateTag({ name: 'twitter:site', content: twSite });
      this.meta.updateTag({ name: 'twitter:creator', content: twSite });
    }
    this.meta.updateTag({ name: 'twitter:title', content: fullTitle });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    if (image) {
      this.meta.updateTag({ name: 'twitter:image', content: image });
      this.meta.updateTag({ name: 'twitter:image:alt', content: fullTitle });
    }

    // ====== Additional meta (no hardcoded vendor / location) ======

    const tcDark = (p?.themeColorDark || '').trim();
    const tcLight = (p?.themeColorLight || '').trim();
    if (tcDark) this.meta.updateTag({ name: 'theme-color', content: tcDark });
    else if (tcLight) this.meta.updateTag({ name: 'theme-color', content: tcLight });

    this.meta.updateTag({ name: 'color-scheme', content: 'dark light' });
    this.meta.updateTag({ name: 'mobile-web-app-capable', content: 'yes' });
    this.meta.updateTag({ name: 'apple-mobile-web-app-capable', content: 'yes' });
    this.meta.updateTag({ name: 'apple-mobile-web-app-status-bar-style', content: 'default' });
    this.meta.updateTag({ name: 'apple-mobile-web-app-title', content: this.siteName });
    this.meta.updateTag({ name: 'application-name', content: this.siteName });
    this.meta.updateTag({ name: 'format-detection', content: 'telephone=yes' });

    this.meta.updateTag({ name: 'referrer', content: 'origin-when-cross-origin' });

    const author = ((p?.metaAuthor || '').trim() || this.siteName).trim();
    this.meta.updateTag({ name: 'author', content: author });
    this.meta.updateTag({ name: 'publisher', content: author });
    this.meta.updateTag({ name: 'copyright', content: `© ${new Date().getFullYear()} ${this.siteName}` });

    if ((p?.geoRegion || '').trim()) {
      this.meta.updateTag({ name: 'geo.region', content: p!.geoRegion!.trim() });
    }
    if ((p?.geoPlacename || '').trim()) {
      this.meta.updateTag({ name: 'geo.placename', content: p!.geoPlacename!.trim() });
    }

    // Extended Open Graph
    this.meta.updateTag({ property: 'og:image:alt', content: fullTitle });
    this.meta.updateTag({ property: 'og:image:type', content: 'image/jpeg' });
    const c = this.getContact();
    if (c.email) this.meta.updateTag({ property: 'og:email', content: c.email });
    if (c.phone[0]) this.meta.updateTag({ property: 'og:phone_number', content: c.phone[0] });
    const addr = p?.address;
    if (addr?.country) this.meta.updateTag({ property: 'og:country-name', content: String(addr.country) });
    if (addr?.city) this.meta.updateTag({ property: 'og:locality', content: String(addr.city) });
    if (addr?.state) this.meta.updateTag({ property: 'og:region', content: String(addr.state) });

    // Dublin Core meta for semantic web
    this.meta.updateTag({ name: 'DC.title', content: fullTitle });
    this.meta.updateTag({ name: 'DC.description', content: description });
    this.meta.updateTag({ name: 'DC.creator', content: this.siteName });
    this.meta.updateTag({ name: 'DC.language', content: 'en-IN' });
    this.meta.updateTag({ name: 'DC.publisher', content: this.siteName });
    this.meta.updateTag({ name: 'DC.subject', content: keywords });
    this.meta.updateTag({ name: 'DC.type', content: ogType === 'article' ? 'Text' : 'InteractiveResource' });
    this.meta.updateTag({ name: 'DC.format', content: 'text/html' });

    // Pinterest
    this.meta.updateTag({ name: 'pinterest-rich-pin', content: 'true' });
    this.meta.updateTag({ name: 'pinterest:description', content: description });

    // Googlebot / Bingbot — align with robots default from branding
    this.meta.updateTag({
      name: 'googlebot',
      content: config.noIndex ? 'noindex, nofollow' : defaultRobots,
    });
    this.meta.updateTag({
      name: 'bingbot',
      content: config.noIndex ? 'noindex, nofollow' : 'index, follow',
    });

    this.meta.updateTag({ name: 'pagetype', content: ogType });

    // Article tags (for all article OG tags)
    if (config.article?.tags) {
      config.article.tags.forEach(tag => {
        this.meta.updateTag({ property: 'article:tag', content: tag });
      });
    }

    // Canonical URL
    this.setCanonicalUrl(pageUrl);
  }

  // ==========================================================================
  // CANONICAL URL
  // ==========================================================================

  /**
   * Set canonical URL for the page
   */
  private setCanonicalUrl(url?: string): void {
    const canonicalUrl = url || this.getCanonicalPath();

    let link = this.document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', canonicalUrl);
  }

  /**
   * Remove canonical URL tag
   */
  private removeCanonicalUrl(): void {
    const link = this.document.querySelector('link[rel="canonical"]');
    if (link) {
      link.remove();
    }
  }

  /**
   * Get the full canonical path from the current router URL
   */
  private getCanonicalPath(): string {
    const path = this.router.url.split('?')[0].split('#')[0];
    return `${this.siteOrigin()}${path}`;
  }

  // ==========================================================================
  // JSON-LD STRUCTURED DATA (Multiple per page)
  // ==========================================================================

  /**
   * Add a JSON-LD script with a unique ID (allows multiple schemas per page)
   */
  private addSchema(id: string, data: object): void {
    const fullId = `${this.SCHEMA_PREFIX}${id}`;

    // Remove existing script with same ID
    const existing = this.document.getElementById(fullId);
    if (existing) {
      existing.remove();
    }

    const script = this.document.createElement('script');
    script.id = fullId;
    script.type = 'application/ld+json';
    script.text = JSON.stringify(data);
    this.document.head.appendChild(script);
  }

  /**
   * Clear all JSON-LD schemas (called automatically on route change)
   */
  private clearAllSchemas(): void {
    const scripts = this.document.querySelectorAll(`script[id^="${this.SCHEMA_PREFIX}"]`);
    scripts.forEach(script => script.remove());
  }

  // ==========================================================================
  // BREADCRUMB SCHEMA
  // ==========================================================================

  /**
   * Set BreadcrumbList schema - auto-prepends Home
   */
  setBreadcrumbSchema(items: BreadcrumbItem[]): void {
    const breadcrumbs: BreadcrumbItem[] = [
      { name: 'Home', url: this.siteOrigin() },
      ...items
    ];

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs.map((item, index) => {
        const element: any = {
          '@type': 'ListItem',
          position: index + 1,
          name: item.name
        };
        if (item.url) {
          element.item = item.url.startsWith('http') ? item.url : `${this.siteOrigin()}${item.url}`;
        }
        return element;
      })
    };
    this.addSchema('breadcrumb', schema);
  }

  // ==========================================================================
  // ORGANIZATION + WEB SITE (institute-wide, from Admin / public branding API)
  // ==========================================================================

  /**
   * Injects Organization and WebSite `@graph` objects from `BrandingService` (public branding payload).
   * Call this after clearing scripts if you need to refresh without a navigation event.
   */
  private applyGlobalInstituteJsonLdFromBranding(): void {
    this.setOrganizationSchema();
    this.setWebSiteSchema();
  }

  /**
   * Organization JSON-LD — from `jsonLd.organization` (Admin `organizationSchemaJson` or API-generated).
   */
  private setOrganizationSchema(): void {
    const schema = this.branding.jsonLdOrganization();
    if (schema && typeof schema === 'object' && Object.keys(schema).length > 0) {
      this.addSchema('organization', schema);
    }
  }

  // ==========================================================================
  // WEBPAGE SCHEMA
  // ==========================================================================

  /**
   * Generic WebPage schema
   */
  setWebPageSchema(config: {
    name: string;
    description: string;
    url?: string;
    type?: string;
    datePublished?: string;
    dateModified?: string;
    speakable?: boolean;
  }): void {
    const pageUrl = config.url || this.getCanonicalPath();
    const schema: any = {
      '@context': 'https://schema.org',
      '@type': config.type || 'WebPage',
      '@id': `${pageUrl}/#webpage`,
      name: config.name,
      description: config.description,
      url: pageUrl,
      isPartOf: { '@id': `${this.siteOrigin()}/#website` },
      about: { '@id': `${this.siteOrigin()}/#organization` },
      inLanguage: 'en-IN'
    };

    if (config.datePublished) {
      schema.datePublished = config.datePublished;
    }
    if (config.dateModified) {
      schema.dateModified = config.dateModified;
    }

    // Speakable structured data for Google Assistant
    if (config.speakable) {
      schema.speakable = {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'h2', '.speakable', '[data-speakable]']
      };
    }

    this.addSchema('webpage', schema);
  }

  // ==========================================================================
  // COURSE SCHEMA
  // ==========================================================================

  /**
   * Course schema with full Google rich result support
   */
  setCourseSchema(config: CourseSchemaConfig): void {
    const schema: any = {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name: config.name,
      description: this.stripHtml(config.description).substring(0, 500),
      url: config.url || this.getCanonicalPath(),
      provider: {
        '@type': 'EducationalOrganization',
        name: config.provider || this.siteName,
        sameAs: this.siteOrigin(),
        url: this.siteOrigin()
      },
      inLanguage: 'en',
      isAccessibleForFree: false
    };

    if (config.image) {
      schema.image = config.image;
    }

    if (config.duration) {
      schema.timeRequired = config.duration;
      schema.hasCourseInstance = {
        '@type': 'CourseInstance',
        courseMode: config.mode?.length ? config.mode.join(', ') : 'Blended',
        courseWorkload: config.duration,
        instructor: {
          '@type': 'Organization',
          name: this.siteName
        }
      };
    }

    if (config.level) {
      schema.educationalLevel = config.level;
    }

    if (config.price) {
      const priceValue = config.price.replace(/[^0-9.]/g, '');
      schema.offers = {
        '@type': 'Offer',
        price: priceValue || '0',
        priceCurrency: 'INR',
        availability: 'https://schema.org/InStock',
        url: config.url || this.getCanonicalPath(),
        validFrom: new Date().toISOString().split('T')[0]
      };
    }

    if (config.rating && config.reviewCount) {
      schema.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: config.rating,
        bestRating: 5,
        ratingCount: config.reviewCount
      };
    }

    if (config.curriculum?.length) {
      schema.syllabusSections = config.curriculum.map(section => ({
        '@type': 'Syllabus',
        name: section.title,
        description: section.topics.join(', ')
      }));
    }

    if (config.highlights?.length) {
      schema.teaches = config.highlights;
    }

    if (config.prerequisites?.length) {
      schema.coursePrerequisites = config.prerequisites;
    }

    this.addSchema('course', schema);
  }

  // ==========================================================================
  // PRODUCT SCHEMA
  // ==========================================================================

  // ==========================================================================
  // ARTICLE SCHEMA
  // ==========================================================================

  /**
   * Article schema for blog posts with full Google rich result support
   */
  setArticleSchema(config: ArticleSchemaConfig): void {
    const pubLogo = this.branding.logoAbsoluteUrl();
    const schema: any = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: config.headline.substring(0, 110),
      description: config.description,
      image: config.image,
      url: config.url || this.getCanonicalPath(),
      datePublished: config.datePublished,
      dateModified: config.dateModified || config.datePublished,
      author: {
        '@type': 'Organization',
        name: config.author || this.siteName,
        url: this.siteOrigin()
      },
      publisher: {
        '@type': 'Organization',
        name: this.siteName,
        ...(pubLogo
          ? { logo: { '@type': 'ImageObject', url: pubLogo } }
          : {}),
      },
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': config.url || this.getCanonicalPath()
      },
      inLanguage: 'en-IN',
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', '.article-content p:first-of-type']
      }
    };

    if (config.tags?.length) {
      schema.keywords = config.tags.join(', ');
    }
    if (config.wordCount) {
      schema.wordCount = config.wordCount;
    }

    this.addSchema('article', schema);
  }

  // ==========================================================================
  // FAQ SCHEMA
  // ==========================================================================

  /**
   * FAQPage schema for FAQ pages
   */
  setFAQSchema(faqs: FAQSchemaItem[]): void {
    if (!faqs?.length) return;

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map(faq => ({
        '@type': 'Question',
        name: this.stripHtml(faq.question),
        acceptedAnswer: {
          '@type': 'Answer',
          text: this.stripHtml(faq.answer)
        }
      }))
    };
    this.addSchema('faq', schema);
  }

  // ==========================================================================
  // SERVICE SCHEMA
  // ==========================================================================

  /**
   * Service schema for service detail pages
   */
  setServiceSchema(config: ServiceSchemaConfig): void {
    const schema: any = {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: config.name,
      description: this.stripHtml(config.description).substring(0, 500),
      url: config.url || this.getCanonicalPath(),
      provider: {
        '@type': 'EducationalOrganization',
        name: this.siteName,
        url: this.siteOrigin()
      },
      areaServed: {
        '@type': 'City',
        name: config.areaServed || this.branding.localityName() || 'India',
      },
      serviceType: config.name
    };

    if (config.image) {
      schema.image = config.image;
    }
    if (config.price) {
      const priceValue = config.price.replace(/[^0-9.]/g, '');
      schema.offers = {
        '@type': 'Offer',
        price: priceValue || '0',
        priceCurrency: 'INR'
      };
    }
    if (config.features?.length) {
      schema.hasOfferCatalog = {
        '@type': 'OfferCatalog',
        name: `${config.name} Features`,
        itemListElement: config.features.map(feature => ({
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: feature
          }
        }))
      };
    }

    this.addSchema('service', schema);
  }

  // ==========================================================================
  // REVIEW / AGGREGATE RATING SCHEMA
  // ==========================================================================

  /**
   * AggregateRating + individual Review schema
   */
  setReviewSchema(config: ReviewSchemaConfig): void {
    const schema: any = {
      '@context': 'https://schema.org',
      '@type': 'EducationalOrganization',
      name: config.name || this.siteName,
      url: this.siteOrigin(),
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: config.ratingValue,
        bestRating: config.bestRating || 5,
        ratingCount: config.reviewCount
      }
    };

    if (config.reviews?.length) {
      schema.review = config.reviews.map(review => ({
        '@type': 'Review',
        author: {
          '@type': 'Person',
          name: review.author
        },
        reviewRating: {
          '@type': 'Rating',
          ratingValue: review.ratingValue,
          bestRating: config.bestRating || 5
        },
        reviewBody: review.reviewBody,
        datePublished: review.datePublished || new Date().toISOString().split('T')[0]
      }));
    }

    this.addSchema('review', schema);
  }

  // ==========================================================================
  // HOW-TO SCHEMA
  // ==========================================================================

  /**
   * HowTo schema for step-by-step guides
   */
  setHowToSchema(config: HowToSchemaConfig): void {
    const schema: any = {
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: config.name,
      description: config.description,
      step: config.steps.map((step, index) => {
        const stepSchema: any = {
          '@type': 'HowToStep',
          position: index + 1,
          name: step.name,
          text: step.text
        };
        if (step.image) {
          stepSchema.image = step.image;
        }
        return stepSchema;
      })
    };

    if (config.totalTime) schema.totalTime = config.totalTime;
    if (config.image) schema.image = config.image;

    this.addSchema('howto', schema);
  }

  // ==========================================================================
  // ITEM LIST SCHEMA
  // ==========================================================================

  /**
   * ItemList schema for list pages (courses, services, blog)
   */
  setItemListSchema(config: ItemListSchemaConfig): void {
    if (!config.items?.length) return;

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: config.name,
      description: config.description || '',
      numberOfItems: config.items.length,
      itemListElement: config.items.map((item, index) => ({
        '@type': 'ListItem',
        position: item.position || index + 1,
        name: item.name,
        url: item.url.startsWith('http') ? item.url : `${this.siteOrigin()}${item.url}`,
        ...(item.image ? { image: item.image } : {}),
        ...(item.description ? { description: item.description } : {})
      }))
    };
    this.addSchema('itemlist', schema);
  }

  // ==========================================================================
  // COLLECTION PAGE SCHEMA (list / hub pages)
  // ==========================================================================

  /**
   * CollectionPage for course, service, and blog listing hubs.
   */
  setCollectionPageSchema(config: CollectionPageSchemaConfig): void {
    const pageUrl = config.url || this.getCanonicalPath();
    const schema: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${pageUrl}/#collection`,
      name: config.name,
      description: config.description,
      url: pageUrl,
      isPartOf: { '@id': `${this.siteOrigin()}/#website` },
      about: { '@id': `${this.siteOrigin()}/#organization` },
      inLanguage: 'en-IN',
    };
    if (config.numberOfItems != null && config.numberOfItems >= 0) {
      schema['numberOfItems'] = config.numberOfItems;
    }
    this.addSchema('collectionpage', schema);
  }

  // ==========================================================================
  // JOB POSTING SCHEMA (careers)
  // ==========================================================================

  /**
   * JobPosting schemas for career openings (Google for Jobs eligibility).
   */
  setJobPostingSchemas(jobs: JobPostingSchemaConfig[]): void {
    if (!jobs?.length) return;
    const orgId = `${this.siteOrigin()}/#organization`;
    const today = new Date().toISOString().split('T')[0];

    jobs.forEach((job, index) => {
      const jobUrl = job.url.startsWith('http') ? job.url : this.getFullUrl(job.url);
      const schema: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'JobPosting',
        title: job.title,
        description: this.stripHtml(job.description).substring(0, 5000),
        url: jobUrl,
        datePosted: job.datePosted || today,
        hiringOrganization: {
          '@type': 'Organization',
          '@id': orgId,
          name: this.siteName,
          sameAs: this.siteOrigin(),
        },
        jobLocation: {
          '@type': 'Place',
          address: this.branding.postalAddressSchema() || {
            '@type': 'PostalAddress',
            addressCountry: 'IN',
          },
        },
        applicantLocationRequirements: {
          '@type': 'Country',
          name: 'India',
        },
        employmentType: job.employmentType || 'FULL_TIME',
      };
      if (job.jobLocation?.trim()) {
        const loc = schema['jobLocation'] as Record<string, unknown>;
        loc['name'] = job.jobLocation.trim();
      }
      this.addSchema(`jobposting-${index}`, schema);
    });
  }

  // ==========================================================================
  // IMAGE GALLERY SCHEMA
  // ==========================================================================

  /**
   * ImageGallery schema for gallery pages
   */
  setImageGallerySchema(config: {
    name: string;
    description: string;
    images: { url: string; caption?: string; name?: string }[];
  }): void {
    if (!config.images?.length) return;

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'ImageGallery',
      name: config.name,
      description: config.description,
      url: this.getCanonicalPath(),
      image: config.images.map(img => ({
        '@type': 'ImageObject',
        url: img.url,
        name: img.name || img.caption || config.name,
        caption: img.caption || ''
      }))
    };
    this.addSchema('gallery', schema);
  }

  // ==========================================================================
  // WEBSITE SCHEMA (institute-wide graph node; `@id` …/#website)
  // ==========================================================================

  /**
   * WebSite JSON-LD — from `jsonLd.website` (Admin `websiteSchemaJson` or API-generated SearchAction, etc.).
   */
  setWebSiteSchema(): void {
    const schema = this.branding.jsonLdWebsite();
    if (schema && typeof schema === 'object' && Object.keys(schema).length > 0) {
      this.addSchema('website', schema);
    }
  }

  // ==========================================================================
  // CONTACT PAGE SCHEMA
  // ==========================================================================

  /**
   * ContactPage schema
   */
  setContactPageSchema(): void {
    const c = this.getContact();
    const phone = c.phone[0] || this.branding.primaryPhone();
    const email = c.email || this.branding.primaryEmail();
    const wa = this.branding.whatsappHref();
    const gbp = this.branding.googleBusinessProfileUrl();
    const contactPoints: Record<string, unknown>[] = [];
    if (phone) {
      contactPoints.push({
        '@type': 'ContactPoint',
        telephone: phone,
        contactType: 'customer service',
        areaServed: 'IN',
        availableLanguage: ['English', 'Hindi'],
      });
    }
    if (email) {
      contactPoints.push({
        '@type': 'ContactPoint',
        email,
        contactType: 'customer service',
        areaServed: 'IN',
        availableLanguage: ['English', 'Hindi'],
      });
    }
    if (wa) {
      contactPoints.push({
        '@type': 'ContactPoint',
        url: wa,
        contactType: 'customer service',
        contactOption: 'https://schema.org/WhatsApp',
        areaServed: 'IN',
        availableLanguage: ['English', 'Hindi'],
      });
    }
    const sameAs = [wa, gbp, this.branding.googleMapsUrl()].filter(Boolean);
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'ContactPage',
      name: `Contact ${this.siteName}`,
      description: `Get in touch with ${this.siteName} for course enquiries, service requests, or any questions.`,
      url: `${this.siteOrigin()}/contact`,
      mainEntity: {
        '@type': 'Organization',
        name: this.siteName,
        url: this.siteOrigin(),
        ...(phone ? { telephone: phone } : {}),
        ...(email ? { email } : {}),
        ...(contactPoints.length ? { contactPoint: contactPoints } : {}),
        ...(sameAs.length ? { sameAs: [...new Set(sameAs)] } : {}),
      },
    };
    this.addSchema('contactpage', schema);
  }

  // ==========================================================================
  // ABOUT PAGE SCHEMA
  // ==========================================================================

  /**
   * AboutPage schema
   */
  setAboutPageSchema(config: {
    name: string;
    description: string;
  }): void {
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'AboutPage',
      name: config.name,
      description: config.description,
      url: `${this.siteOrigin()}/about`,
      mainEntity: { '@id': `${this.siteOrigin()}/#organization` }
    };
    this.addSchema('aboutpage', schema);
  }

  // ==========================================================================
  // EVENT SCHEMA
  // ==========================================================================

  /**
   * Event schema for batch announcements, workshops, webinars
   */
  setEventSchema(config: {
    name: string;
    description: string;
    startDate: string;
    endDate?: string;
    location?: string;
    url?: string;
    image?: string;
    eventAttendanceMode?: 'online' | 'offline' | 'mixed';
    offers?: { price?: string; availability?: string; validFrom?: string };
  }): void {
    const attendanceMode = {
      online: 'https://schema.org/OnlineEventAttendanceMode',
      offline: 'https://schema.org/OfflineEventAttendanceMode',
      mixed: 'https://schema.org/MixedEventAttendanceMode'
    };

    const schema: any = {
      '@context': 'https://schema.org',
      '@type': 'EducationEvent',
      name: config.name,
      description: config.description,
      startDate: config.startDate,
      url: config.url ? `${this.siteOrigin()}${config.url}` : `${this.siteOrigin()}/registration`,
      image: config.image,
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: attendanceMode[config.eventAttendanceMode || 'offline'],
      location: config.eventAttendanceMode === 'online' ? {
        '@type': 'VirtualLocation',
        url: `${this.siteOrigin()}/registration`
      } : {
        '@type': 'Place',
        name: this.siteName,
        ...(this.branding.postalAddressSchema()
          ? { address: this.branding.postalAddressSchema() }
          : {}),
      },
      organizer: {
        '@type': 'Organization',
        name: this.siteName,
        url: this.siteOrigin()
      },
      performer: {
        '@type': 'Organization',
        name: this.siteName
      }
    };

    if (config.endDate) {
      schema.endDate = config.endDate;
    }

    if (config.offers) {
      schema.offers = {
        '@type': 'Offer',
        price: config.offers.price || '0',
        priceCurrency: 'INR',
        availability: config.offers.availability || 'https://schema.org/InStock',
        url: `${this.siteOrigin()}/registration`,
        validFrom: config.offers.validFrom || new Date().toISOString()
      };
    }

    this.addSchema('event', schema);
  }

  // ==========================================================================
  // CONVENIENCE / COMBO METHODS
  // ==========================================================================

  /**
   * Set up full SEO for a simple page (meta + breadcrumb + WebPage schema)
   */
  setupPage(config: {
    title: string;
    description: string;
    keywords?: string;
    image?: string;
    url?: string;
    breadcrumbs: BreadcrumbItem[];
    noIndex?: boolean;
    speakable?: boolean;
    type?: string;
    /** When true (default), inject Organization + WebSite JSON-LD for consistent Knowledge Graph signals */
    includeGlobalStructuredData?: boolean;
  }): void {
    this.updateMeta({
      title: config.title,
      description: config.description,
      keywords: config.keywords,
      image: config.image,
      url: config.url,
      noIndex: config.noIndex
    });

    this.setBreadcrumbSchema(config.breadcrumbs);

    this.setWebPageSchema({
      name: config.title,
      description: config.description,
      url: config.url,
      type: config.type,
      speakable: config.speakable
    });

    if (config.includeGlobalStructuredData !== false) {
      this.applyGlobalInstituteJsonLdFromBranding();
    }
  }

  /**
   * Apply SEO for an already-loaded CMS entity — single source for the
   * `metaAll?.x || metaX || title` fallback chain every detail page repeats.
   */
  setupEntityPage(
    entity: PageItem | null | undefined,
    opts: {
      url: string;
      parent: { name: string; url: string };
      fallbackKeywords?: string;
      speakable?: boolean;
      /** Truncate description for meta — detail pages historically did substring(0, 160). */
      truncateDescription?: number;
    }
  ): void {
    if (!entity) return;
    const e = entity as PageItem & { metaDescription?: string };
    const rawDesc = e.metaAll?.description || e.metaDescription || this.api.getPageShortDesc(e) || this.api.getPageExcerpt(e);
    const description = opts.truncateDescription
      ? this.api.stripHtml(rawDesc).substring(0, opts.truncateDescription)
      : rawDesc;
    this.setupPage({
      title: e.metaAll?.title || e.metaTitle || e.title,
      description,
      keywords: e.metaAll?.keywords || e.metaKeywords || (e.tags || []).join(', ') || opts.fallbackKeywords || '',
      image: this.api.getPageImageUrl(e) || undefined,
      url: opts.url,
      breadcrumbs: [opts.parent, { name: e.title }],
      speakable: opts.speakable ?? true,
    });
  }

  /**
   * Fetch a CMS page by slug and apply its SEO (meta + breadcrumbs + WebPage schema).
   * Single source for the repeated `getCachedPageBySlug → setupPage` pattern across pages.
   * Emits the fetched page so callers can keep local state when needed.
   */
  setupPageFromCmsPage(
    slug: string,
    opts: {
      breadcrumbs?: BreadcrumbItem[] | ((page: PageItem) => BreadcrumbItem[]);
      speakable?: boolean;
      /** Applied instead when the CMS page is missing. */
      fallback?: Parameters<SeoService['setupPage']>[0];
    } = {}
  ): Observable<PageItem | null> {
    return this.api.getCachedPageBySlug<PageItem>(slug).pipe(
      tap((page) => {
        if (!page) {
          if (opts.fallback) this.setupPage(opts.fallback);
          return;
        }
        const breadcrumbs =
          typeof opts.breadcrumbs === 'function' ? opts.breadcrumbs(page) : opts.breadcrumbs || [];
        this.setupPage({
          title: page.metaAll?.title || page.metaTitle || page.title,
          description: page.metaAll?.description || page.metaDescription || this.api.getPageExcerpt(page),
          keywords: page.metaAll?.keywords || page.metaKeywords || (page.tags || []).join(', '),
          image: this.api.getPageImageUrl(page) || undefined,
          breadcrumbs,
          speakable: opts.speakable,
        });
      }),
      catchError(() => {
        if (opts.fallback) this.setupPage(opts.fallback);
        return of(null);
      })
    );
  }

  /**
   * Reset meta to defaults
   */
  resetMeta(): void {
    this.updateMeta({});
  }

  // ==========================================================================
  // UTILITY METHODS
  // ==========================================================================

  /**
   * Strip HTML tags from a string
   */
  stripHtml(html: string): string {
    if (!html) return '';
    return html.replace(/<[^>]*>/g, '').trim();
  }

  /**
   * Generate a full URL from a relative path
   */
  getFullUrl(path: string): string {
    if (path.startsWith('http')) return path;
    return `${this.siteOrigin()}${path.startsWith('/') ? '' : '/'}${path}`;
  }

  /**
   * Get the site URL (for use in components)
   */
  getSiteUrl(): string {
    return this.siteOrigin();
  }
}

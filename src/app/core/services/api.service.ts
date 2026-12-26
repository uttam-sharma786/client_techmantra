/**
 * Generic Dynamic API Service
 * Centralized HTTP client with response validation, filtering, and utilities
 * Angular 21 compatible - All response handling, filtering, and common utilities in one place
 */

import { Injectable, SecurityContext, inject, signal } from '@angular/core';
import { HttpClient, HttpParams, HttpHeaders, HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError, forkJoin, switchMap } from 'rxjs';
import { catchError, map, shareReplay, retry } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import {
  ApiResponse,
  PaginationParams,
  FilterParams,
  QueryParams,
  Category,
  PageItem,
  isLiveStatus,
  createCategoryMap,
  findCategoryBySlugOrName,
} from '../models';
import { API_CONFIG, CATEGORY_SLUGS, STATUS } from '../constants';


// Re-export for backward compatibility
export type { ApiResponse, PaginationParams, FilterParams, QueryParams } from '../models';

// ============================================================================
// INTERFACES
// ============================================================================

export interface ApiRequestOptions {
  headers?: HttpHeaders | Record<string, string>;
  params?: Record<string, any>;
  reportProgress?: boolean;
  withCredentials?: boolean;
}

export interface PublicCatalogData {
  streams: any[];
  courses: PageItem[];
}

export type CategoryMap = Map<string, Category>;

// ============================================================================
// API SERVICE
// ============================================================================

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private http = inject(HttpClient);
  private sanitizer = inject(DomSanitizer);
  private baseUrl: string = environment.apiUrl;

  // Shared Data Cache (for common data that doesn't change often)
  private categoriesCache$ = new Map<string, Observable<Category[]>>();
  private pagesCache$ = new Map<string, Observable<PageItem[]>>();
  private testimonialsCache$ = new Map<string, Observable<any[]>>();
  private faqsCache$ = new Map<string, Observable<any[]>>();
  /**
   * SSOT share for ALL live CMS pages (published + active deduped), fetched once at the max
   * limit. Per-category lookups filter this list client-side instead of issuing one network
   * request per categoryId/status/limit — removes duplicate requests and 404s from stale ids.
   */
  private allLivePagesCache$: Observable<PageItem[]> | null = null;
  /** Slug detail caches — shared by detail pages and repeated navigations. */
  private pageBySlugCache$ = new Map<string, Observable<PageItem | null>>();
  private pageByIdCache$ = new Map<string, Observable<PageItem | null>>();
  private courseBySlugCache$ = new Map<string, Observable<PageItem | null>>();
  /** Shared public stream + course catalog snapshot (prevents duplicate parallel calls). */
  private publicCatalogCache$: Observable<PublicCatalogData> | null = null;
  
  // Cache TTL
  private readonly CACHE_TTL = {
    CATEGORIES: 10 * 60 * 1000, // 10 minutes
    PAGES: 5 * 60 * 1000,        // 5 minutes
    TESTIMONIALS: 5 * 60 * 1000, // 5 minutes
    FAQS: 5 * 60 * 1000,          // 5 minutes
    SLUGS: 5 * 60 * 1000          // 5 minutes
  };

  // Headers
  private defaultHeaders = new HttpHeaders({
    'Accept': 'application/json'
  });

  /** Merged into public course + category APIs when `environment.publicInstituteId` is set (multi-tenant). */
  private catalogScopeParams(): QueryParams {
    const id = environment.publicInstituteId?.trim();
    return id ? { instituteId: id } : {};
  }

  /** Public courses: optional institute scope + `status=active` only. */
  private publicCourseParams(extra?: QueryParams): QueryParams {
    return { status: STATUS.ACTIVE, ...this.catalogScopeParams(), ...(extra || {}) };
  }

  /** Public streams (global): `status=active` only — no institute filter. */
  private publicStreamParams(extra?: QueryParams): QueryParams {
    return { status: STATUS.ACTIVE, ...(extra || {}) };
  }

  // ============================================================================
  // GLOBAL SIGNALS
  // ============================================================================

  private _globalLoading = signal(false);
  readonly globalLoading = this._globalLoading.asReadonly();

  // ============================================================================
  // CORE CRUD
  // ============================================================================

  get<T>(endpoint: string, params?: QueryParams, options?: ApiRequestOptions): Observable<T> {
    return this.http.get<T>(`${this.baseUrl}${endpoint}`, {
      params: this.buildParams(params),
      headers: this.mergeHeaders(options?.headers),
      reportProgress: options?.reportProgress || false
    }).pipe(
      retry(2),
      catchError(this.handleError),
    );
  }

  /** GET with automatic response unwrapping - returns clean array */
  getList<T>(endpoint: string, params?: QueryParams): Observable<T[]> {
    return this.get<ApiResponse<T[]> | T[]>(endpoint, params).pipe(
      map(response => this.normalizeResponse<T>(response))
    );
  }

  post<T>(endpoint: string, body?: any, options?: ApiRequestOptions): Observable<T> {
    return this.http.post<T>(`${this.baseUrl}${endpoint}`, body, {
      headers: this.mergeHeaders(options?.headers),
      params: this.buildParams(options?.params),
      reportProgress: options?.reportProgress || false
    }).pipe(catchError(this.handleError));
  }

  /** POST helper for public lead/enquiry endpoints. */
  create<T>(endpoint: string, data: any, options?: ApiRequestOptions): Observable<T> {
    return this.post<T>(endpoint, data, options);
  }

  // ============================================================================
  // RESPONSE NORMALIZATION - Handle API response validation in service
  // ============================================================================

  /** Normalize API response - unwrap data from ApiResponse or return array directly */
  normalizeResponse<T>(response: T[] | ApiResponse<T[]> | any): T[] {
    if (Array.isArray(response)) return response;
    if (response && typeof response === 'object' && 'data' in response) {
      return Array.isArray(response.data) ? response.data : [];
    }
    return [];
  }

  /** Normalize single item response */
  normalizeSingleResponse<T>(response: T | ApiResponse<T> | any): T | null {
    if (!response) return null;
    if (typeof response === 'object' && 'data' in response) return response.data || null;
    return response;
  }

  // ============================================================================
  // CATEGORY UTILITIES — delegate to core/models helpers (single implementation)
  // ============================================================================

  /** Create category map for O(1) lookups by ID */
  createCategoryMap(categories: Category[]): CategoryMap {
    return createCategoryMap(categories);
  }

  /** Find category by slug or name (case-insensitive) */
  findCategoryBySlugOrName(categories: Category[], slugOrName: string): Category | undefined {
    return findCategoryBySlugOrName(categories, slugOrName);
  }

  /** Get category slug from catId field */
  getCategorySlug(catId: string | Category | undefined, categoryMap: CategoryMap): string {
    if (!catId) return '';
    if (typeof catId === 'object' && catId !== null) return catId.slug || '';
    return categoryMap.get(catId)?.slug || '';
  }

  /** Get category name from catId field */
  getCategoryName(catId: string | Category | undefined, categoryMap: CategoryMap, fallback = ''): string {
    if (!catId) return fallback;
    if (typeof catId === 'object' && catId !== null) return catId.name || fallback;
    return categoryMap.get(catId)?.name || fallback;
  }

  /** Extract ID from populated or string field */
  extractId(field: string | { _id?: string } | null | undefined): string | undefined {
    if (!field) return undefined;
    if (typeof field === 'string') return field;
    return field._id || (field as { id?: string }).id;
  }

  /** CMS pages use `categoryId`; legacy payloads may use `catId`. */
  getPageCategoryRef(
    page: { catId?: string | Category; categoryId?: string | Category } | null | undefined,
  ): string | Category | undefined {
    if (!page) return undefined;
    const p = page as { categoryId?: string | Category; catId?: string | Category };
    return p.categoryId ?? p.catId;
  }

  // ============================================================================
  // TEXT & CONTENT UTILITIES
  // ============================================================================

  /** Strip HTML tags from content */
  stripHtml(html: string | undefined): string {
    if (!html) return '';
    if (typeof document === 'undefined') return html.replace(/<[^>]*>/g, '').trim(); // SSR
    const div = document.createElement('div');
    div.innerHTML = html;
    return div.textContent || div.innerText || '';
  }

  /** Get excerpt from HTML or plain text content */
  getExcerpt(content: string | undefined, maxLength = 150): string {
    if (!content) return '';
    const plainText = this.stripHtml(content);
    if (plainText.length <= maxLength) return plainText;
    const truncated = plainText.substring(0, maxLength);
    const lastSpace = truncated.lastIndexOf(' ');
    return lastSpace > maxLength * 0.8 ? truncated.substring(0, lastSpace) + '...' : truncated + '...';
  }

  /** Format date string to readable format */
  formatDate(dateString: string | Date | undefined, options?: Intl.DateTimeFormatOptions): string {
    if (!dateString) return '';
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return '';
      const defaultOptions: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };
      return date.toLocaleDateString('en-US', options || defaultOptions);
    } catch { return ''; }
  }

  /** Format date as relative time */
  formatDateRelative(dateString: string | Date | undefined): string {
    if (!dateString) return '';
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return '';
      const diffDays = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays === 0) return 'Today';
      if (diffDays === 1) return 'Yesterday';
      if (diffDays < 7) return `${diffDays} days ago`;
      if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
      if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
      return `${Math.floor(diffDays / 365)} years ago`;
    } catch { return ''; }
  }

  /** Calculate reading time from content */
  getReadTime(content: string | undefined, wordsPerMinute = 200): number {
    if (!content) return 1;
    const words = this.stripHtml(content).trim().split(/\s+/).filter(w => w.length > 0).length;
    return Math.max(1, Math.ceil(words / wordsPerMinute));
  }

  /** Sanitize HTML content - also rewrites embedded localhost URLs to prevent Mixed Content */
  getSafeHtml(content: string): SafeHtml {
    if (!content) return this.sanitizer.bypassSecurityTrustHtml('');
    
    // Rewrite any embedded localhost URLs in HTML content (e.g., <img src="http://localhost:3013/uploads/...">)
    const rewrittenContent = this.rewriteHtmlUrls(content);
    const sanitizedContent = this.sanitizer.sanitize(SecurityContext.HTML, rewrittenContent) || '';
    return this.sanitizer.bypassSecurityTrustHtml(sanitizedContent);
  }

  /**
   * Rewrite all localhost/insecure URLs found in HTML content
   * Handles img src, a href, and any other embedded URLs pointing to localhost
   */
  private rewriteHtmlUrls(html: string): string {
    // Strip /api from END of URL only (not from subdomain like api.example.com)
    const productionBaseUrl = this.baseUrl.replace(/\/api$/, '');
    
    // Replace all occurrences of http://localhost:PORT with production base URL
    let result = html.replace(/https?:\/\/localhost(:\d+)?/gi, productionBaseUrl);
    
    // Replace all occurrences of http://127.0.0.1:PORT with production base URL
    result = result.replace(/https?:\/\/127\.0\.0\.1(:\d+)?/gi, productionBaseUrl);

    // Fix malformed URLs where domain is directly followed by "uploads" without slash
    // e.g. https://api.example.comuploads/ → https://api.example.com/uploads/
    result = result.replace(/(https?:\/\/[^/\s"]+\.com)(uploads\/)/gi, '$1/$2');
    
    return result;
  }

  /** Standard image error handler */
  handleImageError(event: Event, fallbackText = '🏢'): void {
    const img = event.target as HTMLImageElement;
    img.style.display = 'none';
    
    // Only manipulate DOM in browser (not during SSR)
    if (typeof document === 'undefined') return;
    
    // Create a fallback emoji element
    const fallback = document.createElement('span');
    fallback.className = 'text-4xl';
    fallback.textContent = fallbackText;
    img.parentNode?.replaceChild(fallback, img);
  }

  /** Get content from PageItem — prefers `content`, then `description`/`desc`/`shortDesc`/`shortDescription` */
  getPageContent(page: { desc?: string; shortDesc?: string; content?: string; description?: string; shortDescription?: string }): string {
    const raw = page.content || page.desc || page.description || page.shortDesc || page.shortDescription || '';
    return raw ? this.rewriteHtmlUrls(raw) : '';
  }

  /** Short description from a CMS entity — `shortDesc`/`shortDescription`/`desc`/`description`, single lookup. */
  getPageShortDesc(page: { shortDesc?: string; shortDescription?: string; desc?: string; description?: string; subtitle?: string } | null | undefined): string {
    if (!page) return '';
    const p = page as Record<string, unknown>;
    for (const k of ['shortDesc', 'shortDescription', 'desc', 'description', 'subtitle']) {
      const v = p[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  }

  /** Get excerpt from PageItem */
  getPageExcerpt(page: { desc?: string; shortDesc?: string; shortDescription?: string; content?: string; description?: string }, maxLength = 150): string {
    const fromShort = page.shortDesc || page.shortDescription;
    if (fromShort) return this.getExcerpt(fromShort, maxLength);
    const fromBody = page.content || page.desc || page.description;
    if (fromBody) return this.getExcerpt(fromBody, maxLength);
    return 'No description available';
  }

  /** Get appropriate icon for values based on title keywords */
  getValueIcon(title: string): string {
    const titleLower = title.toLowerCase();
    if (titleLower.includes('excellence')) return 'fas fa-star';
    if (titleLower.includes('integrity')) return 'fas fa-handshake';
    if (titleLower.includes('innovation')) return 'fas fa-lightbulb';
    if (titleLower.includes('student') || titleLower.includes('centric')) return 'fas fa-heart';
    return 'fas fa-star'; // default
  }

  /** Check if array is not empty */
  isArrayNotEmpty<T>(array: T[] | null | undefined): boolean {
    return Array.isArray(array) && array.length > 0;
  }

  // ============================================================================
  // PAGINATION UTILITIES
  // ============================================================================

  /** Calculate pagination information */
  calculatePaginationInfo(totalItems: number, currentPage: number, itemsPerPage: number) {
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages || 1);

    return {
      currentPage: validCurrentPage,
      totalPages,
      totalItems,
      itemsPerPage,
      hasNextPage: validCurrentPage < totalPages,
      hasPreviousPage: validCurrentPage > 1,
      startIndex: (validCurrentPage - 1) * itemsPerPage,
      endIndex: Math.min(validCurrentPage * itemsPerPage, totalItems)
    };
  }

  /** Generate page numbers array for pagination UI */
  generatePageNumbers(currentPage: number, totalPages: number, maxVisible = 7): number[] {
    if (totalPages <= maxVisible) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const delta = Math.floor((maxVisible - 2) / 2); // Reserve space for first/last
    let start = Math.max(1, currentPage - delta);
    let end = Math.min(totalPages, start + maxVisible - 1);

    // Adjust if we're near the end
    if (end - start < maxVisible - 1) {
      start = Math.max(1, end - maxVisible + 1);
    }

    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  /** Paginate array data */
  paginateArray<T>(items: T[], page: number, itemsPerPage: number): T[] {
    const startIndex = (page - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return items.slice(startIndex, endIndex);
  }

  // ============================================================================
  // IMAGE UTILITIES
  // ============================================================================

  /** Get full image URL from path - rewrites localhost/insecure URLs to production API */
  getImageUrl(imagePath?: string): string {
    if (!imagePath) return '';
    const path = imagePath.trim();
    if (!path) return '';
    // Local static assets ship with the app — never prefix with the API origin.
    if (/^\/?(images|videos|assets)\//.test(path)) {
      return path.startsWith('/') ? path : `/${path}`;
    }
    // Strip /api from END of URL only (not from subdomain like api.example.com)
    const productionBaseUrl = this.baseUrl.replace(/\/api$/, '');

    if (path.startsWith('http')) {
      // Rewrite any localhost or insecure API URLs to the current environment's base URL
      // This fixes Mixed Content warnings when DB stores absolute localhost URLs
      return this.rewriteUploadUrl(path, productionBaseUrl);
    }

    return path.startsWith('/') ? `${productionBaseUrl}${path}` : `${productionBaseUrl}/${path}`;
  }

  /**
   * Full image URL for a CMS entity — tries every common image field.
   * Single source: components should call this instead of hand-rolling
   * `item.image || item.banner` lookups.
   */
  getEntityImageUrl(item: { image?: string; banner?: string; coverImage?: string; thumbnail?: string; featuredImage?: string } | null | undefined): string {
    return this.getPageImageUrl(item);
  }

  /**
   * Raw image path from a CMS page — many records use `banner` while lists only checked `image`.
   */
  private getPageImagePath(page: { image?: string; banner?: string; coverImage?: string; thumbnail?: string; featuredImage?: string } | null | undefined): string {
    if (!page) return '';
    const p = page as Record<string, unknown>;
    const candidates = [p['featuredImage'], p['banner'], p['image'], p['coverImage'], p['thumbnail']];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim()) return c.trim();
    }
    return '';
  }

  private readonly failedPageImages = signal<Set<string>>(new Set());

  private pageImageTrackKey(page: { _id?: string | { _id?: string }; slug?: string } | null | undefined): string {
    if (!page) return '';
    return String(this.extractId(page._id) ?? (page.slug || '')).trim();
  }

  /** Resolve a PageItem image URL, returning '' if that image previously failed to load. */
  resolvePageImage(page: { _id?: string | { _id?: string }; slug?: string; image?: string; banner?: string; coverImage?: string; thumbnail?: string; featuredImage?: string } | null | undefined): string {
    const key = this.pageImageTrackKey(page);
    if (key && this.failedPageImages().has(key)) return '';
    return this.getPageImageUrl(page);
  }

  /** Record a failed PageItem image load so templates cleanly show their icon placeholder. */
  markPageImageFailed(page: { _id?: string | { _id?: string }; slug?: string } | null | undefined): void {
    const key = this.pageImageTrackKey(page);
    if (!key) return;
    this.failedPageImages.update((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  /** Resolved URL for list cards and detail covers */
  getPageImageUrl(page: { image?: string; banner?: string; coverImage?: string; thumbnail?: string; featuredImage?: string } | null | undefined): string {
    return this.getImageUrl(this.getPageImagePath(page));
  }

  /**
   * Rewrite upload URLs to match current environment
   * Handles: http://localhost:PORT/uploads/... → current environment API origin
   * Also handles any other localhost port or HTTP scheme mismatch
   */
  private rewriteUploadUrl(url: string, productionBaseUrl: string): string {
    // Match any localhost URL with any port (e.g., http://localhost:3013, http://localhost:3000)
    const localhostPattern = /^https?:\/\/localhost(:\d+)?/i;
    if (localhostPattern.test(url)) {
      url = url.replace(localhostPattern, productionBaseUrl);
    }
    
    // Match any 127.0.0.1 URL
    const loopbackPattern = /^https?:\/\/127\.0\.0\.1(:\d+)?/i;
    if (loopbackPattern.test(url)) {
      url = url.replace(loopbackPattern, productionBaseUrl);
    }
    
    // If site is HTTPS but image URL is HTTP (non-localhost), upgrade to HTTPS
    if (productionBaseUrl.startsWith('https') && url.startsWith('http://')) {
      url = url.replace('http://', 'https://');
    }

    // Fix malformed URLs where domain is directly followed by "uploads" without slash
    url = url.replace(/(https?:\/\/[^/\s"]+\.com)(uploads\/)/i, '$1/$2');
    
    return url;
  }

  // ============================================================================
  // PUBLIC COURSES (academic Course model — marketing + catalog)
  // ============================================================================

  private formatNumericDuration(duration: unknown, unit: unknown): string {
    const n = typeof duration === 'number' ? duration : Number(duration);
    if (!Number.isFinite(n) || n <= 0) return '';
    const rawUnit = typeof unit === 'string' && unit.trim() ? unit.trim().toLowerCase() : '';
    if (!rawUnit) return String(n);
    const label = n === 1 && rawUnit.endsWith('s') ? rawUnit.slice(0, -1) : rawUnit;
    return `${n} ${label}`;
  }

  /** Map API Course document to legacy PageItem shape used by templates. */
  normalizePublicCourse<T extends PageItem>(raw: Record<string, any> | null | undefined): T | null {
    if (!raw) return null;
    const { categoryId: _omitCat, catId: _omitCatId, ...rest } = raw;
    const title = (raw['title'] || raw['courseName'] || '').trim();
    const durationChip =
      typeof raw['displayDuration'] === 'string' && raw['displayDuration'].trim()
        ? raw['displayDuration'].trim()
        : typeof raw['duration'] === 'string' && raw['duration'].trim()
          ? raw['duration'].trim()
          : this.formatNumericDuration(raw['duration'], raw['durationUnit']);
    return {
      ...rest,
      title,
      slug: raw['slug'] || raw['_id'] || raw['id'] || '',
      streamId: raw['streamId'],
      isShortCourse: Boolean(raw['isShortCourse'] === true || raw['isShortCourse'] === 'true' || raw['isShortCourse'] === 1),
      shortDesc: raw['shortDesc'] ?? raw['shortDescription'],
      desc: raw['desc'] ?? raw['description'],
      content: raw['content'] ?? raw['description'],
      image: raw['featuredImage'] || raw['image'] || raw['banner'],
      duration: durationChip,
    } as unknown as T;
  }

  /**
   * Course detail by slug (replaces CMS Page for course URLs).
   */
  getCourseBySlug<T extends PageItem>(slug: string): Observable<T | null> {
    const safe = encodeURIComponent(slug.trim());
    return this.http.get<any>(`${this.baseUrl}/courses/public/slug/${safe}`).pipe(
      map(response => {
        const one = this.normalizeSingleResponse<Record<string, any>>(response);
        return one ? this.normalizePublicCourse<T>(one) : null;
      }),
      catchError((err: HttpErrorResponse) => {
        if (err.status === 404) {
          return of(null);
        }
        return this.handleError(err);
      })
    );
  }

  /** Active courses for listings, mega menu, and home sections */
  private getPublicCourses(params?: QueryParams): Observable<PageItem[]> {
    return this.getList<PageItem>('/courses/public', {
      limit: 2000,
      sort: 'courseName',
      ...this.publicCourseParams(params),
    }).pipe(
      map(rows => rows.map(r => this.normalizePublicCourse<PageItem>(r as any)!).filter(Boolean))
    );
  }

  private getPublicStreams(params?: QueryParams): Observable<any[]> {
    return this.getList<any>('/streams/public', {
      limit: 100,
      sort: 'order',
      ...this.publicStreamParams(params),
    });
  }

  /**
   * Public catalog snapshot for UI sections (home, header, courses list).
   * Uses one shared observable to avoid duplicate stream/course requests.
   */
  getPublicCatalogData(force = false): Observable<PublicCatalogData> {
    if (this.publicCatalogCache$ && !force) {
      return this.publicCatalogCache$;
    }
    this.publicCatalogCache$ = forkJoin({
      streams: this.getPublicStreams().pipe(catchError(() => of([]))),
      courses: this.getPublicCourses().pipe(catchError(() => of([] as PageItem[]))),
    }).pipe(
      catchError((error) => {
        // Avoid pinning a failed/empty fallback in singleton service cache.
        this.publicCatalogCache$ = null;
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.publicCatalogCache$;
  }

  /** Course options/links should come from the shared catalog snapshot, not direct course calls. */
  getPublicCatalogCourses(): Observable<PageItem[]> {
    return this.getPublicCatalogData().pipe(map(({ courses }) => courses || []));
  }

  /**
   * Related courses in the same academic stream.
   */
  getSiblingCoursesInStream(
    streamId: string,
    exclude?: { entityId?: string; slug?: string },
    maxResults?: number
  ): Observable<PageItem[]> {
    const sid = String(streamId).trim();
    if (!sid) return of([]);
    return this.getPublicCatalogData().pipe(
      map(({ courses }) => {
        let filtered = (courses || []).filter(
          p => String(this.extractId((p as { streamId?: string | { _id?: string } }).streamId) || '') === sid
        );
        if (exclude?.entityId != null) {
          filtered = filtered.filter(p => String((p as any)._id ?? (p as any).id) !== String(exclude.entityId));
        }
        if (exclude?.slug != null) {
          filtered = filtered.filter(p => p.slug !== exclude.slug);
        }
        return maxResults != null ? filtered.slice(0, maxResults) : filtered;
      }),
      catchError(() => of([]))
    );
  }

  // ============================================================================
  // PUBLIC PAGE BY SLUG & SIBLING FILTERS (detail pages — single source of truth)
  // ============================================================================

  /**
   * CMS page by slug. Returns null for 404 (no generic throw) so callers can redirect to /404.
   * Does not use the shared GET retry pipeline — avoids triple-requesting missing slugs.
   */
  getPageBySlug<T extends PageItem>(slug: string): Observable<T | null> {
    const safe = encodeURIComponent(slug.trim());
    return this.http.get<any>(`${this.baseUrl}/pages/public/slug/${safe}`).pipe(
      map(response => this.normalizeSingleResponse<T>(response)),
      catchError((err: HttpErrorResponse) => {
        if (err.status === 404) {
          return of(null);
        }
        return this.handleError(err);
      })
    );
  }

  /** Cached CMS page detail by slug; keeps 404-as-null behavior from getPageBySlug. */
  getCachedPageBySlug<T extends PageItem>(slug: string): Observable<T | null> {
    const safeSlug = slug.trim().toLowerCase();
    if (!safeSlug) return of(null);
    if (!this.pageBySlugCache$.has(safeSlug)) {
      const shared$ = this.getPageBySlug<PageItem>(slug).pipe(
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((err) => {
          this.pageBySlugCache$.delete(safeSlug);
          return throwError(() => err);
        })
      );
      this.pageBySlugCache$.set(safeSlug, shared$);
      setTimeout(() => this.pageBySlugCache$.delete(safeSlug), this.CACHE_TTL.SLUGS);
    }
    return this.pageBySlugCache$.get(safeSlug)! as Observable<T | null>;
  }

  /**
   * CMS page by ID. Returns null for 404.
   * If direct ID endpoint 404s, falls back to searching public pages.
   */
  getPageById<T extends PageItem>(id: string): Observable<T | null> {
    const safe = encodeURIComponent(id.trim());
    return this.http.get<any>(`${this.baseUrl}/pages/public/${safe}`).pipe(
      map(response => this.normalizeSingleResponse<T>(response)),
      catchError((err: HttpErrorResponse) => {
        if (err.status === 404) {
          // Fallback: search in cached public pages
          return this.getCachedPages({ limit: API_CONFIG.MAX_PAGE_LIMIT }).pipe(
            map(pages => (pages.find(p => String(p._id || (p as any).id) === id || p.slug === id) as T) || null),
            catchError(() => of(null))
          );
        }
        return this.handleError(err);
      })
    );
  }

  /** Cached CMS page detail by ID */
  getCachedPageById<T extends PageItem>(id: string): Observable<T | null> {
    const safeId = id.trim();
    if (!safeId) return of(null);
    if (!this.pageByIdCache$.has(safeId)) {
      const shared$ = this.getPageById<PageItem>(safeId).pipe(
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((err) => {
          this.pageByIdCache$.delete(safeId);
          return throwError(() => err);
        })
      );
      this.pageByIdCache$.set(safeId, shared$);
      setTimeout(() => this.pageByIdCache$.delete(safeId), this.CACHE_TTL.SLUGS);
    }
    return this.pageByIdCache$.get(safeId)! as Observable<T | null>;
  }

  /**
   * Cached CMS page detail by ID or Slug.
   * Resolves by ID first if 24-hex Mongo ID, otherwise checks slug cache with ID fallback.
   */
  getCachedPageByIdOrSlug<T extends PageItem>(idOrSlug: string): Observable<T | null> {
    const safe = idOrSlug.trim();
    if (!safe) return of(null);
    const isMongoId = /^[a-fA-F0-9]{24}$/.test(safe);
    if (isMongoId) {
      return this.getCachedPageById<T>(safe);
    }
    return this.getCachedPageBySlug<T>(safe).pipe(
      switchMap(page => {
        if (page) return of(page);
        return this.getCachedPageById<T>(safe);
      })
    );
  }

  /** Cached course detail by slug; keeps 404-as-null behavior from getCourseBySlug. */
  getCachedCourseBySlug<T extends PageItem>(slug: string): Observable<T | null> {
    const safeSlug = slug.trim().toLowerCase();
    if (!safeSlug) return of(null);
    if (!this.courseBySlugCache$.has(safeSlug)) {
      const shared$ = this.getCourseBySlug<PageItem>(slug).pipe(
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((err) => {
          this.courseBySlugCache$.delete(safeSlug);
          return throwError(() => err);
        })
      );
      this.courseBySlugCache$.set(safeSlug, shared$);
      setTimeout(() => this.courseBySlugCache$.delete(safeSlug), this.CACHE_TTL.SLUGS);
    }
    return this.courseBySlugCache$.get(safeSlug)! as Observable<T | null>;
  }

  /**
   * SSOT for CMS pages under a category slug.
   * Components should use this instead of manually combining categories + pages.
   */
  getPagesByCategorySlug(
    slug: string,
    options?: {
      limit?: number;
      status?: string;
      live?: boolean;
      sort?: 'newest' | 'oldest' | 'title' | 'none';
    }
  ): Observable<PageItem[]> {
    const normalizedSlug = slug.trim().toLowerCase();
    const limit = options?.limit ?? API_CONFIG.HEADER_MENU_LIMIT;
    const sort = options?.sort ?? 'none';

    if (!normalizedSlug) return of([]);

    return this.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }).pipe(
      switchMap((categories) => {
        const matchingCategories = this.findCategoriesBySlug(categories, normalizedSlug);

        const categoryIds = matchingCategories.map((c) => String(c._id)).filter(Boolean);
        if (!categoryIds.length) return of([] as PageItem[]);

        // Shared live-pages bucket, filtered client-side — no per-category server request,
        // so stale category ids can't 404 and payloads are fetched once app-wide.
        // Full match set (no early slice) so sort below picks newest/oldest across ALL rows.
        const pages$ = this.getCachedPublicBucketPagesForCategoryIds(categoryIds);

        return pages$.pipe(
          map((pages) => {
            const rows = pages.filter((page) => {
              const pid = this.extractId(this.getPageCategoryRef(page));
              return Boolean(pid && categoryIds.includes(pid));
            });
            const sorted = [...rows];
            if (sort === 'newest') {
              sorted.sort(
                (a, b) =>
                  new Date((b as { createdAt?: string | Date }).createdAt || 0).getTime() -
                  new Date((a as { createdAt?: string | Date }).createdAt || 0).getTime()
              );
            } else if (sort === 'oldest') {
              sorted.sort((a, b) => {
                const aTime = new Date((a as { createdAt?: string | Date }).createdAt || 0).getTime();
                const bTime = new Date((b as { createdAt?: string | Date }).createdAt || 0).getTime();
                if (aTime !== bTime) return aTime - bTime;
                return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });
              });
            } else if (sort === 'title') {
              sorted.sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }));
            }
            return sorted.slice(0, limit);
          }),
          catchError(() => of([] as PageItem[]))
        );
      }),
      catchError(() => of([] as PageItem[]))
    );
  }

  /**
   * Matches live categories against a slug (or name) with known aliases —
   * 'workshop(s)', 'service(s)', 'courses', 'services-banner'. Shared by
   * getPagesByCategorySlug and getCategoryBySlug so matching stays single-source.
   */
  private findCategoriesBySlug(categories: Category[], normalizedSlug: string): Category[] {
    return (categories || []).filter((c) => {
      const s = String(c.slug || '').trim().toLowerCase();
      const n = String(c.name || '').trim().toLowerCase();
      if (s === normalizedSlug || n === normalizedSlug) return true;
      if (
        normalizedSlug === 'services-banner' ||
        normalizedSlug === 'service-banner' ||
        normalizedSlug === 'services banner' ||
        normalizedSlug === 'service banner'
      ) {
        return (
          s === 'services-banner' ||
          s === 'services banner' ||
          s === 'service-banner' ||
          s === 'service banner' ||
          s === 'servicesbanner' ||
          n === 'services banner' ||
          n === 'services-banner' ||
          n === 'service banner' ||
          n === 'service-banner' ||
          n === 'servicesbanner'
        );
      }
      if (normalizedSlug === 'workshops' || normalizedSlug === 'workshop') {
        return s === 'workshops' || s === 'workshop' || n === 'workshops' || n === 'workshop';
      }
      if (normalizedSlug === 'services' || normalizedSlug === 'service') {
        return (
          (s === 'services' || s === 'service' || n === 'services' || n === 'service') &&
          !s.includes('banner') &&
          !n.includes('banner')
        );
      }
      if (normalizedSlug === 'courses' || normalizedSlug === 'course') {
        return s === 'courses' || s === 'course' || n === 'courses' || n === 'course';
      }
      return false;
    });
  }

  /**
   * Resolve a single CMS category by slug/name (with alias normalization).
   * Used by CMS-driven sections for admin-managed headers (name/description).
   */
  getCategoryBySlug(slug: string): Observable<Category | null> {
    const normalizedSlug = slug.trim().toLowerCase();
    if (!normalizedSlug) return of(null);
    return this.getCachedCategories({ limit: API_CONFIG.HEADER_CATEGORIES_LIMIT }).pipe(
      map((categories) => this.findCategoriesBySlug(categories, normalizedSlug)[0] || null),
      catchError(() => of(null))
    );
  }

  /**
   * Stat figures from the CMS `stats` category — page.title = value,
   * subtitle/shortDesc = label, icon = Font Awesome class. Empty when unmanaged.
   */
  getCmsStats(limit = 12): Observable<{ value: string; label: string; icon: string }[]> {
    return this.getPagesByCategorySlug(CATEGORY_SLUGS.STATS, {
      limit,
      status: 'published',
      live: true,
      sort: 'oldest',
    }).pipe(
      map((pages) =>
        (pages || [])
          .map((p) => ({
            value: String(p.title || '').trim(),
            label: String(p.subtitle || p.shortDesc || p.shortDescription || '').trim(),
            icon: String(p.icon || '').trim(),
          }))
          .filter((s) => s.value.length > 0)
      ),
      catchError(() => of([]))
    );
  }

  /** Trust-badge labels from the CMS `trust-badges` category (page.title = label). */
  getCmsTrustBadges(limit = 10): Observable<string[]> {
    return this.getPagesByCategorySlug(CATEGORY_SLUGS.TRUST_BADGES, {
      limit,
      status: 'published',
      live: true,
      sort: 'oldest',
    }).pipe(
      map((pages) => (pages || []).map((p) => String(p.title || '').trim()).filter(Boolean)),
      catchError(() => of([]))
    );
  }

  /**
   * Pages in `categoryId`, excluding current item by `_id` or `slug` (related/sub grids).
   */
  filterSiblingPages(
    pages: PageItem[],
    categoryId: string,
    exclude?: { entityId?: string; slug?: string }
  ): PageItem[] {
    return pages.filter(p => {
      const pid = this.extractId(this.getPageCategoryRef(p));
      if (!pid || pid !== categoryId) return false;
      const rawId = (p as any)._id ?? (p as any).id;
      if (exclude?.entityId != null && rawId != null && String(rawId) === String(exclude.entityId)) {
        return false;
      }
      if (exclude?.slug != null && p.slug === exclude.slug) return false;
      return true;
    });
  }

  /** Live sibling pages from the category-scoped public bucket cache. */
  getSiblingLivePagesInCategory(
    categoryId: string,
    exclude?: { entityId?: string; slug?: string },
    maxResults?: number
  ): Observable<PageItem[]> {
    const cid = String(categoryId || '').trim();
    if (!cid) return of([]);
    return this.getCachedPublicBucketPagesForCategoryIds([cid]).pipe(
      map((pages) => {
        const list = this.filterSiblingPages(pages, cid, exclude);
        return maxResults != null ? list.slice(0, maxResults) : list;
      }),
      catchError(() => of([]))
    );
  }

  // ============================================================================
  // OPTIMIZED CACHED API CALLS (Prevents Duplicate Requests)
  // ============================================================================

  /**
   * Get categories with caching - USE THIS instead of direct getList('/categories/public')
   * All categories are cached for 10 minutes and shared across components
   */
  getCachedCategories(params?: QueryParams): Observable<Category[]> {
    const merged: QueryParams = { ...this.catalogScopeParams(), ...(params || {}) };
    return this.getOrCreateSharedList$(this.categoriesCache$, merged, this.CACHE_TTL.CATEGORIES, (p) =>
      this.getList<Category>('/categories/public', p)
    );
  }

  /** Get pages with caching — 5 minutes per unique query key */
  getCachedPages(params?: QueryParams): Observable<PageItem[]> {
    return this.getOrCreateSharedList$(this.pagesCache$, params, this.CACHE_TTL.PAGES, (p) =>
      this.getList<PageItem>('/pages/public', p)
    );
  }

  /**
   * CMS pages for category buckets (training, career, …): merge `published` + `active` public API
   * results (deduped) — tenants often use only one of those as the live marker.
   */
  /**
   * SSOT: ALL live CMS pages (published + active deduped), fetched once and shared app-wide.
   * Backed by {@link getCachedPublicBucketPages}; all per-category callers filter this list
   * client-side so each unique page payload is fetched exactly once per TTL.
   */
  getCachedPublicBucketPages(limit: number = API_CONFIG.MAX_PAGE_LIMIT): Observable<PageItem[]> {
    if (!this.allLivePagesCache$) {
      const scope = this.catalogScopeParams();
      const fetchAll = forkJoin({
        published: this.getCachedPages({
          limit: API_CONFIG.MAX_PAGE_LIMIT,
          status: 'published',
          ...scope,
        }).pipe(catchError(() => of([] as PageItem[]))),
        active: this.getCachedPages({
          limit: API_CONFIG.MAX_PAGE_LIMIT,
          status: STATUS.ACTIVE,
          ...scope,
        }).pipe(catchError(() => of([] as PageItem[]))),
      }).pipe(
        map(({ published, active }) => {
          const byId = new Map<string, PageItem>();
          for (const p of published) {
            const id = String(p._id ?? p.id ?? '');
            if (id) byId.set(id, p);
          }
          for (const p of active) {
            const id = String(p._id ?? p.id ?? '');
            if (id) byId.set(id, p);
          }
          return [...byId.values()].filter((row) => isLiveStatus(row.status));
        })
      );
      this.allLivePagesCache$ = fetchAll.pipe(shareReplay({ bufferSize: 1, refCount: true }));
      setTimeout(() => (this.allLivePagesCache$ = null), this.CACHE_TTL.PAGES);
    }
    return this.allLivePagesCache$.pipe(map((rows) => (limit ? rows.slice(0, limit) : rows)));
  }

  /**
   * Live pages restricted to the given category IDs.
   * Filters the shared live-page bucket client-side — no server `categoryId=` request, so stale
   * ids never produce 404s and every caller shares the single cached payload.
   */
  getCachedPublicBucketPagesForCategoryIds(
    categoryIds: string[],
    limit: number = API_CONFIG.MAX_PAGE_LIMIT
  ): Observable<PageItem[]> {
    const uniq = [...new Set(categoryIds.map((id) => String(id).trim()).filter(Boolean))];
    if (!uniq.length) {
      return of([] as PageItem[]);
    }
    return this.getCachedPublicBucketPages().pipe(
      map((pages) => {
        const matches = pages.filter(
          (page) => this.extractId(this.getPageCategoryRef(page)) != null
            && uniq.includes(this.extractId(this.getPageCategoryRef(page))!)
        );
        return limit ? matches.slice(0, limit) : matches;
      }),
      catchError(() => of([] as PageItem[]))
    );
  }

  getCachedTestimonials(params?: QueryParams): Observable<any[]> {
    return this.getOrCreateSharedList$(this.testimonialsCache$, params, this.CACHE_TTL.TESTIMONIALS, (p) =>
      this.getList<any>('/testimonials/public', p)
    );
  }

  private getCachedFaqs(params?: QueryParams): Observable<any[]> {
    return this.getOrCreateSharedList$(this.faqsCache$, params, this.CACHE_TTL.FAQS, (p) =>
      this.getList<any>('/faqs/public', p)
    );
  }

  /**
   * Canonical FAQ source for the website.
   * Fetch once (active + max limit), then let pages filter client-side by category.
   */
  getAllActiveFaqs(): Observable<any[]> {
    return this.getCachedFaqs({
      limit: API_CONFIG.MAX_PAGE_LIMIT,
      status: STATUS.ACTIVE,
    });
  }

  /**
   * Public FAQs filtered by courseId (server-side via /faqs/public?courseId=).
   * Reuses getCachedFaqs (SSOT) — backend applies filterFields.courseId.
   */
  getPublicFaqsByCourseId(courseId: string): Observable<any[]> {
    return this.getCachedFaqs({
      limit: API_CONFIG.MAX_PAGE_LIMIT,
      status: STATUS.ACTIVE,
      courseId,
    });
  }

  // ============================================================================
  // PRIVATE METHODS
  // ============================================================================

  /** Stable JSON key for param-based shareReplay caches */
  private sortedParamsKey(params?: QueryParams): string {
    if (!params || Object.keys(params).length === 0) return '{}';
    const sorted = Object.keys(params)
      .sort()
      .reduce((acc, key) => ({ ...acc, [key]: params![key] }), {} as QueryParams);
    return JSON.stringify(sorted);
  }

  private static readonly MAX_SHARED_CACHE_ENTRIES = 64;

  private trimSharedCacheBucket<T>(bucket: Map<string, Observable<T[]>>): void {
    while (bucket.size >= ApiService.MAX_SHARED_CACHE_ENTRIES) {
      const oldest = bucket.keys().next().value;
      if (oldest === undefined) break;
      bucket.delete(oldest);
    }
  }

  private getOrCreateSharedList$<T>(
    bucket: Map<string, Observable<T[]>>,
    params: QueryParams | undefined,
    ttlMs: number,
    fetchList: (p: QueryParams | undefined) => Observable<T[]>
  ): Observable<T[]> {
    const cacheKey = this.sortedParamsKey(params);
    if (!bucket.has(cacheKey)) {
      this.trimSharedCacheBucket(bucket);
      const shared$ = fetchList(params).pipe(
        shareReplay({ bufferSize: 1, refCount: false }),
        catchError((err) => {
          bucket.delete(cacheKey);
          return throwError(() => err);
        })
      );
      bucket.set(cacheKey, shared$);
      setTimeout(() => bucket.delete(cacheKey), ttlMs);
    }
    return bucket.get(cacheKey)!;
  }

  private mergeHeaders(customHeaders?: HttpHeaders | Record<string, string>): HttpHeaders {
    if (!customHeaders) return this.defaultHeaders;
    if (customHeaders instanceof HttpHeaders) {
      return this.defaultHeaders.keys().reduce((h, k) => h.set(k, this.defaultHeaders.get(k)!), customHeaders);
    }
    return Object.keys(customHeaders).reduce((h, k) => h.set(k, customHeaders[k]), this.defaultHeaders);
  }

  private buildParams(params?: Record<string, any>): HttpParams {
    let httpParams = new HttpParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') httpParams = httpParams.set(k, v.toString());
      });
    }
    return httpParams;
  }

  private handleError(error: HttpErrorResponse): Observable<never> {
    const messages: Record<number, string> = {
      400: 'Bad request: Invalid data provided',
      401: 'Unauthorized: Authentication required',
      403: 'Forbidden: Access denied',
      404: 'Not found: Resource does not exist',
      500: 'Internal server error',
      503: 'Service unavailable'
    };
    const errorMessage = error.error instanceof ErrorEvent
      ? `Client error: ${error.error.message}`
      : messages[error.status] || `Server error: ${error.status} - ${error.message}`;
    return throwError(() => new Error(errorMessage));
  }
}

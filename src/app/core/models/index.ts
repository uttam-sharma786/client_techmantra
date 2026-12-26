
// ============================================================================
// BASE & COMMON TYPES
// ============================================================================

/** Base entity interface - all entities extend this */
export interface BaseEntity {
  _id?: string;
  id?: string | number;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

/** Standard API response wrapper */
export interface ApiResponse<T> {
  data: T;
  success?: boolean;
  message?: string;
  error?: string;
  total?: number;
  page?: number;
  limit?: number;
  meta?: ResponseMeta;
}

/** Response metadata for pagination */
export interface ResponseMeta {
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  hasNext?: boolean;
  hasPrev?: boolean;
}

/** Pagination parameters */
export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

/** Generic filter parameters */
export interface FilterParams extends Record<string, any> {
  search?: string;
  status?: string;
  catId?: string;
  [key: string]: any;
}

/** Combined query parameters */
export type QueryParams = PaginationParams & FilterParams;

export interface SeoMeta {
  title?: string;
  description?: string;
  keywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
}

export interface MediaItem {
  url: string;
  alt?: string;
  caption?: string;
  type: 'image' | 'video' | 'document';
  thumbnail?: string;
}

// ============================================================================
// CATEGORY MODEL
// ============================================================================

export interface Category extends BaseEntity {
  name: string;
  slug: string;
  image?: string;
  icon?: string;
  shortDesc?: string;
  desc?: string;
  parent?: string | Category | null;
  /** Mongoose/CMS field when `parent` is not populated — same semantics as {@link Category.parent}. */
  parentId?: string | Category | null;
  status?: 'active' | 'inactive' | string | number;
  order?: number;
}

// ============================================================================
// PAGE/SERVICE MODEL - Generic page content
// ============================================================================

export interface PageItem extends BaseEntity {
  title: string;
  slug: string;
  subtitle?: string;
  shortDesc?: string;
  desc?: string;
  /** Raw CMS field names (Page/Category models store these; desc/shortDesc are aliases). */
  shortDescription?: string;
  description?: string;
  content?: string;
  /** CMS API fields (Mongo Page model); website templates often still use metaAll alias. */
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  /** Legacy populated alias from API */
  categoryId?: string | Category;
  image?: string;
  banner?: string;
  /** Optional CMS background video path (home hero banners). */
  video?: string;
  icon?: string;
  catId?: string | Category;
  status?: 'active' | 'inactive' | 'published' | string | number;
  featured?: boolean;
  metaAll?: SeoMeta;
  // Blog specific
  tags?: string[];
  // Service specific
  industries?: string[];
  // Course specific
  duration?: string;
  isShortCourse?: boolean;
  mode?: string[];
  level?: string;
  price?: string;
  curriculum?: CurriculumItem[];
  highlights?: string[];
  software?: string[];
  careerPaths?: string[];
  prerequisites?: string[];
  features?: string[];
}

export interface CurriculumItem {
  title: string;
  topics: string[];
  duration?: string;
  summary?: string;
  learningObjectives?: string[];
  projectTitle?: string;
  sortOrder?: number;
}

// ============================================================================
// COURSE MODELS
// ============================================================================

export interface Course extends PageItem {
  category?: CourseCategory | string;
  subcategory?: string;
  enrollmentCount?: number;
  rating?: number;
  reviewCount?: number;
  isFeatured?: boolean;
  isShortCourse?: boolean;
  isActive?: boolean;
  gallery?: MediaItem[];
  seo?: SeoMeta;
  /** PDF or asset path */
  brochure?: string;
  streamId?: string | { _id?: string };
  // Tagline banner fields - dynamic per course
  taglineBanner?: string;
  taglineEyebrow?: string;
  taglineDescription?: string;
  taglineCtaLabel?: string;
  taglineCtaLink?: string;
}

export interface CourseCategory extends Category {
  postCount?: number;
}

// ============================================================================
// SERVICE MODELS
// ============================================================================

export interface Service extends PageItem {
  process?: ServiceProcess[];
  pricing?: ServicePricing;
  caseStudies?: CaseStudy[];
  gallery?: MediaItem[];
  order?: number;
  seo?: SeoMeta;
}

export interface ServiceProcess {
  step: number;
  title: string;
  description: string;
  icon?: string;
}

export interface ServicePricing {
  type: 'fixed' | 'hourly' | 'project' | 'contact';
  startingFrom?: number;
  currency?: string;
  description?: string;
}

export interface CaseStudy {
  title: string;
  description: string;
  image: string;
  results?: string[];
}

// ============================================================================
// TESTIMONIAL MODELS
// ============================================================================

export interface Testimonial extends BaseEntity {
  name: string;
  fullName?: string;
  clientName?: string;
  designation?: string;
  clientRole?: string;
  company?: string;
  clientCompany?: string;
  course?: string;
  image?: string;
  content: string;
  testimonial?: string;
  testimonialText?: string;
  shortDesc?: string;
  rating?: number;
  status?: 'active' | 'inactive' | string | number;
  isApproved?: boolean;
  isFeatured?: boolean;
}

// ============================================================================
// TEAM MODELS
// ============================================================================

export interface TeamMember extends BaseEntity {
  name: string;
  designation: string;
  department?: string;
  bio?: string;
  image?: string;
  qualifications?: string[];
  specializations?: string[];
  experience?: number;
  social?: {
    linkedin?: string;
    twitter?: string;
    email?: string;
  };
  order?: number;
  status?: 'active' | 'inactive' | string | number;
}

// ============================================================================
// PARTNER MODELS
// ============================================================================

export interface Partner extends BaseEntity {
  name: string;
  logo?: string;
  image?: string;
  website?: string;
  type?: 'college' | 'company' | 'placement' | 'technology' | string;
  description?: string;
  order?: number;
  status?: 'active' | 'inactive' | string | number;
}

// ============================================================================
// ENQUIRY MODELS
// ============================================================================

export interface Enquiry extends BaseEntity {
  type?: 'general' | 'course' | 'service' | 'callback' | 'newsletter' | 'contact' | string;
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message?: string;
  courseId?: string;
  serviceId?: string;
  source?: string;
  status?: 'new' | 'contacted' | 'converted' | 'closed' | string;
}

// ============================================================================
// FORM MODELS
// ============================================================================

export interface ContactForm {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
}

export interface RegistrationForm {
  name: string;
  email: string;
  phone: string;
  course: string;
  mode: string;
  qualification: string;
  message: string;
}

// ============================================================================
// HOME PAGE MODELS
// ============================================================================

export interface ServiceCategory {
  id: string;
  name: string;
  icon: string;
  description: string;
  services: ServiceItem[];
  color: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  slug: string;
  features?: string[];
  duration?: string;
  image?: string;
}

export interface Value {
  icon: string;
  title: string;
  description: string;
}

// ============================================================================
// FAQ MODELS
// ============================================================================

export interface FAQ extends BaseEntity {
  question: string;
  answer: string;
  category?: string;
  catId?: string;
  order?: number;
  status?: 'active' | 'inactive' | string | number;
}

// ============================================================================
// NAVIGATION
// ============================================================================

export interface NavItem {
  label: string;
  path: string;
  icon?: string;
  children?: NavItem[];
  isExternal?: boolean;
  badge?: string;
  hasSubmenu?: boolean;
  highlight?: boolean; // Used to highlight "View All" items in menu
  queryParams?: { [key: string]: string }; // Query parameters for the route
}

// ============================================================================
// GALLERY
// ============================================================================

export interface GalleryItem extends BaseEntity {
  title?: string;
  name?: string;
  description?: string;
  image?: string;
  category?: string;
  catId?: string | Category;
  tags?: string[];
  order?: number;
  status?: 'active' | 'inactive' | string | number;
}

export interface GalleryResponse {
  data: GalleryItem[];
  total: number;
  page: number;
  limit: number;
}

// ============================================================================
// UTILITY TYPES & FUNCTIONS
// ============================================================================

/** Map type for O(1) category lookups by ID */
export type CategoryMap = Map<string, Category>;

/** Helper to create a category map from array for O(1) lookups */
export function createCategoryMap(categories: Category[]): CategoryMap {
  return new Map(categories.map(cat => [cat._id!, cat]));
}

/** Helper to extract category ID from various formats */
export function getCategoryId(catId: string | Category | { _id: string } | undefined): string | undefined {
  if (!catId) return undefined;
  if (typeof catId === 'string') return catId;
  return catId._id;
}

/** Helper to get category from map or populate object */
function getCategoryFromMap(
  catId: string | Category | { _id: string; name?: string } | undefined,
  categoryMap?: CategoryMap
): Category | undefined {
  if (!catId) return undefined;
  
  // If already populated object with name, return as Category
  if (typeof catId === 'object' && 'name' in catId && catId.name) {
    return catId as Category;
  }
  
  // Look up in map
  const id = getCategoryId(catId);
  return id && categoryMap ? categoryMap.get(id) : undefined;
}

/** Helper to extract category name from various formats */
export function getCategoryName(
  catId: string | Category | { _id: string; name?: string } | undefined, 
  categoryMap?: CategoryMap,
  fallback = 'Uncategorized'
): string {
  const category = getCategoryFromMap(catId, categoryMap);
  return category?.name || fallback;
}

/** True when API `status` means visible / published (single rule for catalog + CMS rows). */
export function isLiveStatus(status: string | number | undefined): boolean {
  if (status === 1) return true;
  if (typeof status === 'string') {
    const s = status.trim().toLowerCase();
    return s === 'active' || s === 'published';
  }
  return false;
}

/** Helper to find category by slug or name */
export function findCategoryBySlugOrName(
  categories: Category[], 
  slugOrName: string
): Category | undefined {
  const lower = slugOrName.toLowerCase();
  return categories.find(cat => 
    cat.slug?.toLowerCase() === lower || 
    cat.name?.toLowerCase() === lower
  );
}

/** Parent id for hierarchical categories (API may send `parent` or `parentId`). */
export function getCategoryParentRefId(cat: Category): string | undefined {
  const p = cat.parent;
  if (typeof p === 'string') return p;
  if (p && typeof p === 'object') return p._id;
  const pid = (cat as { parentId?: string | { _id?: string } | null }).parentId;
  if (pid == null) return undefined;
  if (typeof pid === 'object') return pid._id;
  return String(pid);
}

/** Helper to get pages/items by category ID */
export function getItemsByCategoryId<T extends { catId?: string | Category | { _id: string }; status?: string | number }>(
  items: T[], 
  categoryId: string
): T[] {
  return items.filter(item => {
    const itemCatId = getCategoryId(item.catId);
    return itemCatId === categoryId && isLiveStatus(item.status);
  });
}

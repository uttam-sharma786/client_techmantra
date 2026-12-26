#!/usr/bin/env npx tsx
/**
 * Dynamic Sitemap Generator
 * 
 * Fetches all courses, services, workshops, and blog posts from the API
 * and generates a comprehensive sitemap.xml with all static and dynamic URLs.
 * 
 * Usage:
 *   npx tsx scripts/generate-sitemap.ts
 *   npm run generate-sitemap
 * 
 * This script should be run:
 *   - Before each production deployment
 *   - As part of CI/CD pipeline
 *   - Periodically via cron job to keep sitemap fresh
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { productionPublicUrls } from '../src/environments/environment.common';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function trimTrailingSlash(u: string): string {
  return u.replace(/\/$/, '');
}

// ============================================================================
// CONFIGURATION
// ============================================================================
// Defaults match environment.prod / environment.common (productionPublicUrls).
// Override with SITE_URL and API_URL (e.g. local: SITE_URL=http://localhost:4300 API_URL=http://localhost:3013/api).

const API_URL = trimTrailingSlash(
  (process.env.API_URL || productionPublicUrls.apiUrl).trim(),
);

async function resolveSiteUrlForSitemap(): Promise<string> {
  const fromEnv = process.env.SITE_URL?.trim();
  if (fromEnv) return trimTrailingSlash(fromEnv);
  try {
    const url = new URL(`${API_URL}/institutes/public/branding`);
    const response = await fetch(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return trimTrailingSlash(productionPublicUrls.siteUrl);
    const json: unknown = await response.json();
    const data =
      json && typeof json === 'object' && 'data' in json
        ? (json as { data?: { publicSiteUrl?: string } }).data
        : (json as { publicSiteUrl?: string });
    const raw = data?.publicSiteUrl?.trim();
    if (raw) return trimTrailingSlash(raw);
  } catch {
    /* use static default */
  }
  return trimTrailingSlash(productionPublicUrls.siteUrl);
}

// Static pages with their priorities and change frequencies
const STATIC_PAGES: Array<{
  path: string;
  priority: number;
  changefreq: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
}> = [
  { path: '/', priority: 1.0, changefreq: 'weekly' },
  { path: '/about', priority: 0.8, changefreq: 'monthly' },
  { path: '/courses', priority: 0.9, changefreq: 'weekly' },
  { path: '/services', priority: 0.9, changefreq: 'weekly' },
  { path: '/workshops', priority: 0.85, changefreq: 'weekly' },
  { path: '/blog', priority: 0.8, changefreq: 'daily' },
  { path: '/contact', priority: 0.8, changefreq: 'monthly' },
  { path: '/gallery', priority: 0.6, changefreq: 'weekly' },
  { path: '/faq', priority: 0.6, changefreq: 'monthly' },
  { path: '/testimonials', priority: 0.7, changefreq: 'weekly' },
  { path: '/registration', priority: 0.9, changefreq: 'monthly' },
  { path: '/career', priority: 0.7, changefreq: 'weekly' },
  { path: '/training', priority: 0.85, changefreq: 'weekly' },
  { path: '/pages/privacy-policy', priority: 0.3, changefreq: 'yearly' },
  { path: '/pages/terms-and-condition', priority: 0.3, changefreq: 'yearly' },
];

// URL prefix mapping based on category type
const TYPE_PREFIX_MAP: Record<string, string> = {
  course: '/courses',
  service: '/services',
  workshop: '/workshops',
  blog: '/blog',
  industry: '/industry',
  page: '/pages',
};

// Priority mapping based on type
const TYPE_PRIORITY_MAP: Record<string, number> = {
  course: 0.8,
  service: 0.7,
  workshop: 0.75,
  blog: 0.6,
  industry: 0.6,
  page: 0.5,
};

// Change frequency mapping based on type
const TYPE_CHANGEFREQ_MAP: Record<string, string> = {
  course: 'weekly',
  service: 'monthly',
  workshop: 'weekly',
  blog: 'weekly',
  industry: 'monthly',
  page: 'monthly',
};

// Category slugs per type — matches the live CMS (e.g. 'workshop' is singular there).
const CATEGORY_TYPE_SLUGS: Record<string, string[]> = {
  course: ['courses', 'course'],
  service: ['services', 'service'],
  workshop: ['workshops', 'workshop'],
  blog: ['blog', 'blogs'],
  industry: ['industry', 'industries'],
};

/** Kebab-case a CMS slug/title for the URL segment (CMS slugs can contain spaces). */
function slugifySegment(value: string | undefined): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ============================================================================
// TYPES
// ============================================================================

interface Category {
  _id: string;
  name: string;
  slug: string;
  type?: string;
  parent?: string;
  status?: string;
}

interface PageItem {
  _id: string;
  title: string;
  slug: string;
  /** Current schema */
  categoryId?: string | Category;
  /** Legacy alias */
  catId?: string | Category;
  status?: string;
  updatedAt?: string;
  createdAt?: string;
  type?: string;
}

function getPageCategoryRef(page: PageItem): string | Category | undefined {
  return page.categoryId ?? page.catId;
}

interface SitemapUrl {
  loc: string;
  lastmod: string;
  changefreq: string;
  priority: number;
}

// ============================================================================
// API HELPERS
// ============================================================================

async function fetchFromApi<T>(endpoint: string, params?: Record<string, string>): Promise<T> {
  const url = new URL(`${API_URL}${endpoint}`);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      url.searchParams.append(key, value);
    });
  }

  try {
    const response = await fetch(url.toString(), {
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(30000), // 30s timeout
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    return data as T;
  } catch (error: any) {
    console.warn(`  ⚠️  Failed to fetch ${endpoint}: ${error.message}`);
    return [] as T;
  }
}

// ============================================================================
// DATA FETCHING
// ============================================================================

async function fetchCategories(): Promise<Category[]> {
  try {
    const result = await fetchFromApi<any>('/categories/public', { limit: '200', status: 'published' });
    const categories = result?.data || result || [];
    console.log(`  ✅ Found ${categories.length} categories`);
    return categories;
  } catch {
    console.warn('  ⚠️  Could not fetch categories');
    return [];
  }
}

async function fetchPages(): Promise<PageItem[]> {
  try {
    const result = await fetchFromApi<any>('/pages/public', { limit: '1000', status: 'published' });
    const pages = result?.data || result || [];
    console.log(`  ✅ Found ${pages.length} pages`);
    return pages;
  } catch {
    console.warn('  ⚠️  Could not fetch pages');
    return [];
  }
}

// ============================================================================
// SITEMAP GENERATION
// ============================================================================

function typeFromSlug(slug: string | undefined): string | null {
  const s = String(slug || '').trim().toLowerCase();
  for (const [type, slugs] of Object.entries(CATEGORY_TYPE_SLUGS)) {
    if (slugs.includes(s)) return type;
  }
  return null;
}

function getCategoryType(
  catId: string | Category | undefined,
  categoryMap: Map<string, Category>,
  coursesCategoryIds: Set<string>,
  typeCategoryIds: Map<string, string>
): string {
  if (!catId) return 'page';

  // If category is a populated object, prefer slug when present
  if (typeof catId === 'object' && catId !== null && catId.slug) {
    const t = typeFromSlug(catId.slug);
    if (t) return t;
  }

  const id = typeof catId === 'object' && catId !== null ? catId._id : catId;
  if (!id) return 'page';

  // Check if this category is the courses root or a child of courses
  if (coursesCategoryIds.has(id)) return 'course';

  // Check if this category id belongs to a known type
  const direct = typeCategoryIds.get(id);
  if (direct) return direct;

  // Check by looking up the category and checking its parent
  const category = categoryMap.get(id);
  if (category) {
    const t = typeFromSlug(category.slug);
    if (t) return t;
    if (coursesCategoryIds.has(category._id)) return 'course';
    // Check if parent is the courses category
    if (category.parent && coursesCategoryIds.has(category.parent)) return 'course';
  }

  return 'page';
}

function formatDate(dateString?: string): string {
  if (!dateString) return new Date().toISOString().split('T')[0];
  try {
    return new Date(dateString).toISOString().split('T')[0];
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function generateSitemapXml(urls: SitemapUrl[]): string {
  const today = new Date().toISOString().split('T')[0];

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n';
  xml += '        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n';
  xml += '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"\n';
  xml += '        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9\n';
  xml += '        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">\n';
  xml += `  <!-- Generated on ${today} -->\n`;
  xml += `  <!-- Total URLs: ${urls.length} -->\n\n`;

  // Group URLs by section for readability
  const staticUrls = urls.filter(
    u =>
      !u.loc.includes('/courses/') &&
      !u.loc.includes('/services/') &&
      !u.loc.includes('/workshops/') &&
      !u.loc.includes('/blog/'),
  );
  const courseUrls = urls.filter(u => u.loc.includes('/courses/'));
  const serviceUrls = urls.filter(u => u.loc.includes('/services/'));
  const workshopUrls = urls.filter(u => u.loc.includes('/workshops/'));
  const blogUrls = urls.filter(u => u.loc.includes('/blog/'));

  const addSection = (sectionUrls: SitemapUrl[], comment: string) => {
    if (sectionUrls.length === 0) return;
    xml += `  <!-- ${comment} (${sectionUrls.length} URLs) -->\n`;
    for (const url of sectionUrls) {
      xml += '  <url>\n';
      xml += `    <loc>${escapeXml(url.loc)}</loc>\n`;
      xml += `    <lastmod>${url.lastmod}</lastmod>\n`;
      xml += `    <changefreq>${url.changefreq}</changefreq>\n`;
      xml += `    <priority>${url.priority.toFixed(1)}</priority>\n`;
      xml += '  </url>\n';
    }
    xml += '\n';
  };

  addSection(staticUrls, 'Static Pages');
  addSection(courseUrls, 'Course Pages');
  addSection(serviceUrls, 'Service Pages');
  addSection(workshopUrls, 'Workshop Pages');
  addSection(blogUrls, 'Blog Posts');

  xml += '</urlset>\n';
  return xml;
}

// ============================================================================
// MAIN
// ============================================================================

async function main() {
  const SITE_URL = await resolveSiteUrlForSitemap();

  console.log('\n🗺️  Dynamic sitemap generator\n');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  console.log(`📌 Site URL: ${SITE_URL}`);
  console.log(`📌 API URL:  ${API_URL}\n`);

  const today = new Date().toISOString().split('T')[0];
  const urls: SitemapUrl[] = [];

  // ── Step 1: Add static pages ──
  console.log('📄 Adding static pages...');
  for (const page of STATIC_PAGES) {
    urls.push({
      loc: `${SITE_URL}${page.path}`,
      lastmod: today,
      changefreq: page.changefreq,
      priority: page.priority,
    });
  }
  console.log(`  ✅ Added ${STATIC_PAGES.length} static pages\n`);

  // ── Step 2: Fetch categories ──
  console.log('📂 Fetching categories...');
  const categories = await fetchCategories();
  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    categoryMap.set(cat._id, cat);
  }

  // Build category type sets based on parent-child hierarchy
  // Find root category IDs by slug (matches live CMS slugs via CATEGORY_TYPE_SLUGS)
  let coursesRootId = '';
  const coursesCategoryIds = new Set<string>();
  const typeCategoryIds = new Map<string, string>();

  for (const cat of categories) {
    const type = typeFromSlug(cat.slug);
    if (!type) continue;
    typeCategoryIds.set(cat._id, type);
    if (type === 'course') {
      coursesRootId = cat._id;
      coursesCategoryIds.add(cat._id);
    }
  }

  // Add all children of the courses root category
  for (const cat of categories) {
    if (cat.parent === coursesRootId) {
      coursesCategoryIds.add(cat._id);
    }
  }

  console.log(`  📚 Course categories: ${coursesCategoryIds.size} (root + subcategories)`);
  for (const type of ['service', 'workshop', 'blog', 'industry']) {
    const found = [...typeCategoryIds.values()].includes(type);
    console.log(`  ${found ? '✅' : '⚠️ '} ${type} category: ${found ? 'found' : 'not found'}`);
  }
  console.log();

  // ── Step 3: Fetch all pages ──
  console.log('📝 Fetching dynamic pages...');
  const pages = await fetchPages();
  console.log();

  // ── Step 4: Build dynamic URLs ──
  console.log('🔗 Building dynamic URLs...');
  const dynamicUrlsAdded = { course: 0, service: 0, workshop: 0, blog: 0, industry: 0, page: 0 };
  const existingSlugs = new Set(STATIC_PAGES.map(p => p.path));

  for (const page of pages) {
    const status = String(page.status || '').toLowerCase();
    if (!page.slug || (status !== 'published' && status !== 'active')) continue;

    const type = getCategoryType(
      getPageCategoryRef(page),
      categoryMap,
      coursesCategoryIds,
      typeCategoryIds,
    );
    const prefix = TYPE_PREFIX_MAP[type] || '/pages';
    // CMS slugs can contain spaces/mixed case — emit the normalized segment the app resolves.
    const segment = slugifySegment(page.slug) || slugifySegment(page.title);
    if (!segment) continue;
    const fullPath = `${prefix}/${segment}`;

    // Skip if already added as static page
    if (existingSlugs.has(fullPath)) continue;
    existingSlugs.add(fullPath);

    urls.push({
      loc: `${SITE_URL}${fullPath}`,
      lastmod: formatDate(page.updatedAt || page.createdAt),
      changefreq: TYPE_CHANGEFREQ_MAP[type] || 'monthly',
      priority: TYPE_PRIORITY_MAP[type] || 0.5,
    });

    dynamicUrlsAdded[type as keyof typeof dynamicUrlsAdded] =
      (dynamicUrlsAdded[type as keyof typeof dynamicUrlsAdded] || 0) + 1;
  }

  console.log(`  📚 Courses:   ${dynamicUrlsAdded.course} URLs`);
  console.log(`  🔧 Services:  ${dynamicUrlsAdded.service} URLs`);
  console.log(`  🎓 Workshops: ${dynamicUrlsAdded.workshop} URLs`);
  console.log(`  📰 Blog:      ${dynamicUrlsAdded.blog} URLs`);
  console.log(`  🏭 Industry:  ${dynamicUrlsAdded.industry} URLs`);
  console.log(`  📄 Pages:    ${dynamicUrlsAdded.page} URLs\n`);

  // ── Step 5: Generate XML ──
  console.log('📝 Generating sitemap XML...');
  const sitemapXml = generateSitemapXml(urls);

  // ── Step 6: Write to file ──
  const outputPath = path.join(__dirname, '..', 'public', 'sitemap.xml');
  fs.writeFileSync(outputPath, sitemapXml, 'utf-8');
  console.log(`  ✅ Written to: ${outputPath}`);
  console.log(`  📊 Total URLs: ${urls.length}`);
  console.log(`  📏 File size:  ${(Buffer.byteLength(sitemapXml) / 1024).toFixed(1)} KB\n`);

  // ── Step 7: Validate ──
  console.log('✔️  Validation:');
  console.log(`  ${urls.length <= 50000 ? '✅' : '❌'} URL count ${urls.length}/50,000 (Google limit)`);
  console.log(`  ${Buffer.byteLength(sitemapXml) <= 52428800 ? '✅' : '❌'} File size ${(Buffer.byteLength(sitemapXml) / 1024 / 1024).toFixed(2)}MB/50MB (Google limit)`);
  console.log();

  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🎉 Sitemap generation complete!\n');
}

main().catch((error) => {
  console.error('\n❌ Sitemap generation failed:', error.message);
  process.exit(1);
});

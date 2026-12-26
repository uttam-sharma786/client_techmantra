/**
 * Slug helpers — single source for URL segment generation from CMS entities.
 * CMS slugs may contain spaces/mixed case ("Company Recruitment Model Card - Home"),
 * so links always emit a normalized segment and detail pages resolve by matching
 * the normalized slug/title — never a raw Mongo `_id` in the URL.
 */

/** Lowercase kebab-case slug from any label. */
export function slugify(value: string | null | undefined): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isMongoId(value: string | null | undefined): boolean {
  return /^[a-fA-F0-9]{24}$/.test(String(value || '').trim());
}

/**
 * Canonical URL segment for a CMS page: normalized slug → normalized title → _id.
 * `_id` is only a last-resort fallback for entities with neither field.
 */
export function pageUrlSegment(page: { slug?: string; title?: string; _id?: unknown } | null | undefined): string {
  if (!page) return '';
  return (
    slugify(page.slug) ||
    slugify(page.title) ||
    String(page._id || '')
  );
}

/** True when `segment` matches the page's normalized slug or title (or its raw _id). */
export function matchesPageSegment(
  page: { slug?: string; title?: string; _id?: unknown } | null | undefined,
  segment: string,
): boolean {
  if (!page || !segment) return false;
  return (
    pageUrlSegment(page) === segment ||
    String(page._id || '') === segment
  );
}

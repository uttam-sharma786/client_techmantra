/**
 * Catalog scoping helpers — category tree walks + institute alignment for the public catalog.
 * {@link alignPublicCoursesOnly} is the entry point for stream/course UIs that must not
 * depend on CMS categories/pages.
 */

import { Category, PageItem, getCategoryParentRefId } from '../models';

export function extractEntityId(raw: unknown): string | undefined {
  if (raw == null || raw === '') return undefined;
  if (typeof raw === 'string' || typeof raw === 'number') return String(raw).trim();
  if (typeof raw === 'object' && '_id' in (raw as object)) {
    const id = (raw as { _id?: unknown })._id;
    return id != null ? String(id).trim() : undefined;
  }
  return undefined;
}

/** Normalized API/Mongo id string for comparisons and Set keys. */
export function normalizeEntityId(raw: unknown): string | undefined {
  const x = extractEntityId(raw);
  if (x == null) return undefined;
  const t = String(x).trim();
  return t.length ? t : undefined;
}

/** Parent link from API (`parent`, `parentId`, populated refs). */
export function categoryParentId(cat: Category): string | undefined {
  const ref = getCategoryParentRefId(cat);
  return normalizeEntityId(ref);
}

export function pageCategoryId(page: PageItem): string | undefined {
  const p = page as PageItem & { category?: unknown; category_id?: unknown };
  const raw = p.categoryId ?? p.catId ?? p.category ?? p.category_id;
  return normalizeEntityId(raw);
}

export function courseInstituteId(page: PageItem): string | undefined {
  return extractEntityId((page as { instituteId?: unknown }).instituteId);
}

/**
 * Short-course flag on the Course model (admin "Short Course" toggle).
 * Single source for the check — listings exclude these so they only appear
 * in the dedicated Short Courses section.
 */
export function isShortCoursePage(page: PageItem | null | undefined): boolean {
  if (!page) return false;
  const val = (page as unknown as Record<string, unknown>)['isShortCourse'];
  return val === true || val === 'true' || val === 1;
}

/** Root category id plus every descendant id (iterative). */
export function descendantCategoryIdsSet(categories: Category[], rootId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const c of categories) {
    const id = normalizeEntityId(c._id);
    const pid = categoryParentId(c);
    // Ignore malformed self-parent links; they otherwise create an endless walk.
    if (!id || !pid || id === pid) continue;
    if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
    childrenByParent.get(pid)!.push(id);
  }
  const out = new Set<string>();
  const start = normalizeEntityId(rootId);
  if (!start) return out;
  const frontier = [start];
  while (frontier.length) {
    const id = frontier.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    const kids = childrenByParent.get(id);
    if (kids) {
      for (const childId of kids) {
        if (!out.has(childId)) frontier.push(childId);
      }
    }
  }
  return out;
}

const sortCategoryByName = (a: Category, b: Category) =>
  (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });

/**
 * Direct children of the Training root, sorted by name.
 */
export function directChildCategories(categories: Category[], trainingRootId: string): Category[] {
  const normalizedRoot = normalizeEntityId(trainingRootId);
  if (!normalizedRoot) return [];
  return categories
    .filter(c => !!normalizeEntityId(c._id) && categoryParentId(c) === normalizedRoot)
    .sort(sortCategoryByName);
}

/**
 * Tabs for `/training`: usually **direct children** of Training (Summer / Winter).
 * If there is a **single** intermediate folder (e.g. Training → Programs → Summer/Winter), use **its** children
 * as the tabs so season pages still match the UI.
 */
export function resolveTrainingTabRoots(categories: Category[], trainingRootId: string): Category[] {
  const direct = directChildCategories(categories, trainingRootId);
  if (direct.length !== 1) return direct;

  const onlyId = normalizeEntityId(direct[0]._id);
  if (!onlyId) return direct;

  const grandchildren = categories
    .filter(c => !!normalizeEntityId(c._id) && categoryParentId(c) === onlyId)
    .sort(sortCategoryByName);

  return grandchildren.length ? grandchildren : direct;
}

/**
 * Training CMS shape: **Training** (root) → **Summer Training** & **Winter Training** (tabs).
 * A page belongs to a tab when its category is that season or **any descendant** of it:
 * walk from the page category up toward the root until we hit the season tab id.
 */
export function trainingPageMatchesSeasonTab(
  pageCategoryIdValue: string | undefined,
  seasonTabCategoryId: string,
  categories: Category[]
): boolean {
  const pc = normalizeEntityId(pageCategoryIdValue);
  const tab = normalizeEntityId(seasonTabCategoryId);
  if (!pc || !tab) return false;
  let cur: string | undefined = pc;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    if (cur === tab) return true;
    const cat = categories.find(ch => normalizeEntityId(ch._id) === cur);
    cur = cat ? categoryParentId(cat) : undefined;
  }
  return false;
}

export function filterCoursesForCatalog(
  courses: PageItem[],
  instituteId?: string
): PageItem[] {
  if (!instituteId) return courses;
  return courses.filter(co => {
    const iid = courseInstituteId(co);
    return !iid || String(iid) === String(instituteId);
  });
}

/**
 * Public course list scoped by `environment.publicInstituteId` only.
 * Use for catalog UIs that must not depend on CMS categories/pages.
 */
export function alignPublicCoursesOnly(courses: PageItem[], envInstituteId?: string): PageItem[] {
  const scope = (envInstituteId || '').trim() || undefined;
  return filterCoursesForCatalog(courses, scope);
}

/** Deduplicate catalog items by normalized `_id` (falling back to `slug`) while preserving order. */
export function dedupePages(pages: PageItem[]): PageItem[] {
  const seen = new Set<string>();
  const out: PageItem[] = [];
  for (const page of pages) {
    if (!page) continue;
    const key = normalizeEntityId(page._id) || (page.slug || '').trim();
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    out.push(page);
  }
  return out;
}

import type { PageItem } from '../models';
import { pageUrlSegment } from './slug.util';

export const WORKSHOP_OCCUPATION_OPTIONS = [
  'Student',
  'Working professional',
  'Fresher',
  'Entrepreneur',
  'Faculty',
  'Other',
] as const;

export const WORKSHOP_EXPERIENCE_OPTIONS = [
  'Beginner',
  'Some experience',
  'Advanced',
] as const;

export type WorkshopMeta = {
  startAt?: string;
  endAt?: string;
  venue?: string;
  mode?: string;
  fee?: string;
  displayFee?: string;
  seats?: number;
  registrationOpen?: boolean;
  trainer?: string;
  applyDeadline?: string;
  highlights?: string[];
};

/** Delegate to the shared canonical segment resolver — single source of truth. */
export function getWorkshopSlug(w: { slug?: string; _id?: string; title?: string } | null | undefined): string {
  return pageUrlSegment(w);
}

export function isWorkshopCategory(cat: { slug?: string; name?: string } | null | undefined): boolean {
  if (!cat) return false;
  const slug = String(cat.slug || '').toLowerCase().trim();
  const name = String(cat.name || '').toLowerCase().trim();
  return (
    slug === 'workshops' ||
    slug === 'workshop' ||
    slug.includes('workshop') ||
    name === 'workshops' ||
    name === 'workshop' ||
    name.includes('workshop')
  );
}

export function isWorkshopPageItem(page: PageItem | null | undefined, categories?: any[]): boolean {
  if (!page) return false;

  const rawCatRef = (page as any).categoryId ?? (page as any).catId;

  // 1. Check if populated category object matches workshop category
  if (typeof rawCatRef === 'object' && rawCatRef !== null) {
    const catSlug = String(rawCatRef.slug || '');
    const catName = String(rawCatRef.name || '');
    if (isWorkshopCategory({ slug: catSlug, name: catName })) return true;
    // If it belongs to another category (courses, services, industry, team, etc.), exclude it
    return false;
  }

  // 2. Check if category ID string matches any workshop category from the categories list
  const catId = typeof rawCatRef === 'string' ? rawCatRef : String(rawCatRef || '');
  if (catId && Array.isArray(categories) && categories.length > 0) {
    const matched = categories.find((c) => String(c._id || c.id) === catId);
    if (matched) {
      return isWorkshopCategory(matched);
    }
  }

  // 3. If category is undefined/null but specific workshop schedule details (startAt + venue/fee) exist
  const meta = getWorkshopMeta(page);
  if (meta.startAt && (meta.venue || meta.displayFee || meta.fee || meta.trainer)) {
    return true;
  }

  return false;
}

export function getWorkshopMeta(page: PageItem | null | undefined): WorkshopMeta {
  const raw = (page as { metadata?: { workshop?: WorkshopMeta } })?.metadata?.workshop;
  if (!raw || typeof raw !== 'object') return { registrationOpen: true };
  return {
    ...raw,
    registrationOpen: raw.registrationOpen !== false,
  };
}

export function isWorkshopRegistrationOpen(meta: WorkshopMeta): boolean {
  if (meta.registrationOpen === false) return false;
  if (meta.applyDeadline) {
    const d = new Date(meta.applyDeadline);
    if (!Number.isNaN(d.getTime()) && d < new Date()) return false;
  }
  return true;
}

export function parseWorkshopDate(dateStr: string | Date | null | undefined): Date | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return Number.isNaN(dateStr.getTime()) ? null : dateStr;

  const str = String(dateStr).trim();
  if (!str) return null;

  // If format is YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [year, month, day] = str.split('-').map(Number);
    return new Date(year, month - 1, day, 10, 0, 0); // 10:00 AM local time
  }

  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatWorkshopDateRange(meta: WorkshopMeta): string {
  if (!meta.startAt && !meta.endAt) return '';
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };
  const start = parseWorkshopDate(meta.startAt);
  const end = parseWorkshopDate(meta.endAt);
  if (start && end) {
    if (start.toDateString() === end.toDateString()) {
      return start.toLocaleDateString('en-IN', opts);
    }
    return `${start.toLocaleDateString('en-IN', opts)} – ${end.toLocaleDateString('en-IN', opts)}`;
  }
  if (start) return start.toLocaleDateString('en-IN', opts);
  if (end) return end.toLocaleDateString('en-IN', opts);
  return '';
}

/**
 * Filter and sort workshops to find the nearest upcoming workshop whose startAt date is in the future.
 */
export function getNextUpcomingWorkshop(workshops: PageItem[]): PageItem | null {
  if (!Array.isArray(workshops) || !workshops.length) return null;
  const now = Date.now();

  const validUpcoming = workshops
    .map((w) => {
      const meta = getWorkshopMeta(w);
      const parsed = parseWorkshopDate(meta.startAt);
      const startMs = parsed ? parsed.getTime() : 0;
      return { item: w, meta, startMs };
    })
    .filter(({ meta, startMs }) => {
      if (!startMs || Number.isNaN(startMs)) return false;
      if (startMs <= now) return false;
      return meta.registrationOpen !== false;
    })
    .sort((a, b) => a.startMs - b.startMs);

  return validUpcoming.length > 0 ? validUpcoming[0].item : null;
}

export type WorkshopCountdown = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  daysStr: string;
  hoursStr: string;
  minutesStr: string;
  secondsStr: string;
  formatted: string;
  isExpired: boolean;
};

/**
 * Filter and sort workshops to find all upcoming workshops whose startAt date is in the future.
 */
export function getUpcomingWorkshopsList(workshops: PageItem[]): PageItem[] {
  if (!Array.isArray(workshops) || !workshops.length) return [];
  const now = Date.now();

  return workshops
    .map((w) => {
      const meta = getWorkshopMeta(w);
      const parsed = parseWorkshopDate(meta.startAt);
      const startMs = parsed ? parsed.getTime() : 0;
      return { item: w, meta, startMs };
    })
    .filter(({ meta, startMs }) => {
      if (!startMs || Number.isNaN(startMs)) return false;
      if (startMs <= now) return false;
      return meta.registrationOpen !== false;
    })
    .sort((a, b) => a.startMs - b.startMs)
    .map(({ item }) => item);
}

/**
 * Extract time from startAt date string if available (e.g. "10:00 AM")
 */
export function formatWorkshopTime(meta: WorkshopMeta): string {
  if (!meta.startAt) return '';
  const str = String(meta.startAt).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return '10:00 AM – 01:00 PM';
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return '';
  const hours = d.getHours();
  const minutes = d.getMinutes();
  if (hours === 0 && minutes === 0) return '10:00 AM';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

/**
 * Calculate remaining days, hours, minutes, seconds until targetDate with 2-digit strings and formatted string.
 */
export function calculateWorkshopCountdown(targetDate: Date | string | null | undefined): WorkshopCountdown {
  const zero = {
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    daysStr: '00',
    hoursStr: '00',
    minutesStr: '00',
    secondsStr: '00',
    formatted: '00 Days : 00 Hours : 00 Minutes : 00 Seconds',
    isExpired: true,
  };

  if (!targetDate) return zero;
  const parsed = parseWorkshopDate(targetDate);
  if (!parsed) return zero;
  const targetMs = parsed.getTime();
  if (Number.isNaN(targetMs)) return zero;

  const diff = targetMs - Date.now();
  if (diff <= 0) return zero;

  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / (3600 * 24));
  const hours = Math.floor((totalSeconds % (3600 * 24)) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const daysStr = String(days).padStart(2, '0');
  const hoursStr = String(hours).padStart(2, '0');
  const minutesStr = String(minutes).padStart(2, '0');
  const secondsStr = String(seconds).padStart(2, '0');

  return {
    days,
    hours,
    minutes,
    seconds,
    daysStr,
    hoursStr,
    minutesStr,
    secondsStr,
    formatted: `${daysStr} Days : ${hoursStr} Hours : ${minutesStr} Minutes : ${secondsStr} Seconds`,
    isExpired: false,
  };
}



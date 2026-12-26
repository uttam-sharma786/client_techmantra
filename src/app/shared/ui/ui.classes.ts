/**
 * UI · Centralized class strings (single source of truth).
 *
 * Theme rules:
 * - Surfaces use **stone** (page wash) + **neutral** (dark UI / ink) — warm blacks, no slate-blue cast.
 * - Accents: neutral/stone monochrome (semantic token name preserved as `gold` site-wide).
 * - Avoid **slate-*** for dark backgrounds (reads navy on many displays).
 */
export const UI = {
  // Layout containers ------------------------------------------------------
  /** Vertical rhythm: use `base` for primary bands, `compact` for dense stacks; pair with `surface` | `muted` for alternating rows. */
  section: {
    base: 'relative py-10 sm:py-12',
    compact: 'relative py-8 sm:py-10',
    surface: 'bg-white dark:bg-neutral-950',
    muted: 'bg-stone-50 dark:bg-neutral-900',
    /** Default `<main>` wash — bands above use surface/muted on top of this. */
    page: 'min-w-0 bg-stone-50 dark:bg-neutral-950',
    /** Inner-page hero (title + breadcrumb): fixed vertical padding; borders use stone not slate. */
    hero:
      'relative isolate overflow-hidden border-b border-stone-200 bg-white py-8 dark:border-white/5 dark:bg-neutral-950 sm:py-10',
    // Container puts horizontal padding INSIDE max-w-7xl, mirroring the header pattern
    // so every page edge aligns perfectly with the header logo & footer columns at every viewport.
    container: 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8',
  },

  // Typography -------------------------------------------------------------
  text: {
    eyebrow:
      'text-[11px] font-bold uppercase tracking-[0.22em] text-neutral-800 dark:text-neutral-300',
    title:
      'font-display text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white sm:text-3xl lg:text-4xl',
    titleSm:
      'font-display text-xl font-semibold tracking-tight text-neutral-900 dark:text-white sm:text-2xl',
    subtitle:
      'mt-2 max-w-5xl text-sm text-neutral-600 dark:text-neutral-300 sm:text-[15px]',
  },

  // Buttons ----------------------------------------------------------------
  btn: {
    primary:
      'inline-flex items-center justify-center gap-2 rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-bold text-white shadow-soft transition hover:-translate-y-0.5 hover:bg-neutral-800 dark:bg-gold-500 dark:text-neutral-950 dark:hover:bg-gold-400',
    primaryLg:
      'inline-flex items-center justify-center gap-2 rounded-2xl bg-neutral-900 px-6 py-3.5 text-sm font-bold text-white shadow-soft transition hover:-translate-y-0.5 hover:bg-neutral-800 dark:bg-gold-500 dark:text-neutral-950 dark:hover:bg-gold-400',
    secondary:
      'inline-flex items-center justify-center gap-2 rounded-full border border-stone-300 bg-white/70 px-5 py-2.5 text-sm font-bold text-neutral-800 backdrop-blur transition hover:border-neutral-900 hover:text-neutral-950 dark:border-white/15 dark:bg-white/5 dark:text-neutral-100 dark:hover:border-white dark:hover:text-white',
    secondaryLg:
      'inline-flex items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white/70 px-6 py-3.5 text-sm font-bold text-neutral-800 backdrop-blur transition hover:border-neutral-900 hover:text-neutral-950 dark:border-white/15 dark:bg-white/5 dark:text-neutral-100 dark:hover:border-white dark:hover:text-white',
    iconCircle:
      'grid h-10 w-10 place-items-center rounded-full border border-stone-300 text-neutral-700 transition hover:border-neutral-900 hover:text-neutral-950 dark:border-white/15 dark:text-neutral-200 dark:hover:border-white',
  },

  // Cards ------------------------------------------------------------------
  card: {
    base:
      'rounded-3xl border border-stone-200 bg-white transition dark:border-white/10 dark:bg-neutral-900',
    interactive:
      'group rounded-3xl border border-stone-200 bg-white transition hover:-translate-y-1 hover:border-neutral-300 hover:shadow-soft dark:border-white/10 dark:bg-neutral-900',
    compact:
      'rounded-2xl border border-stone-200 bg-white p-3 transition dark:border-white/10 dark:bg-neutral-900',
  },

  // Pills + tags -----------------------------------------------------------
  pill: {
    base:
      'inline-flex items-center gap-2 rounded-full bg-neutral-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-800 dark:text-neutral-200',
  },
} as const;

export type UiTokens = typeof UI;

/**
 * Shared public-site defaults — keep in sync with:
 * - admin/backend/src/config/techmantra-public-defaults.ts (production URL patch for DB/API)
 * - CORS: set PUBLIC_SITE_URL on the API to the same canonical origin as siteUrl
 *
 * Sitemap / CI: SITE_URL and API_URL env vars should match these production values.
 */
export const productionPublicUrls = {
  siteUrl: 'https://www.techmantraindia.org',
  apiUrl: 'https://api.techmantraindia.org/api',
} as const;

/** Copy used before GET /institutes/public/branding (and as Angular fallbacks). */
export const sharedBrandingDefaults = {
  siteName: 'Training Institute',
  siteTagline: 'Professional programs with expert mentors and placement support',
  siteDescription:
    'Industry-aligned courses in AI, software, design, and engineering — with hands-on projects and career guidance.',

  contact: {
    phone: [''] as string[],
    email: '',
    address: '',
    mapUrl: '',
  },

  /** Google Business Profile share link — CMS branding payload overrides this. */
  googleBusinessProfileUrl: 'https://share.google/90J6DcfDLXXHgxuwX',

  social: {
    facebook: '',
    twitter: '',
    linkedin: '',
    youtube: '',
    instagram: '',
    whatsapp: '',
  },

  seo: {
    defaultTitle: 'Training Institute — Professional Courses & Certification',
    defaultDescription:
      'Certification-focused programs with live projects, mentors, and placement support.',
    defaultKeywords:
      'professional training, certification courses, online learning, classroom training',
    twitterSite: '',
    /** Matches former static index.html robots default */
    defaultRobots:
      'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  },

  /** Former static index.html theme + shell */
  shell: {
    themeColorLight: '#fafaf9',
    themeColorDark: '#09090b',
    msTileColor: '#09090b',
  },

  /**
   * Static branding from `public/images/logo3.webp` until GET /institutes/public/branding
   * provides `logo` / `favicon` uploads. Icons generated at `public/images/icons/`.
   */
  brandingFallback: {
    logoPath: '/images/logo3.webp',
    faviconIco: '/images/icons/favicon.ico',
    favicon16: '/images/icons/favicon-16x16.png',
    favicon32: '/images/icons/favicon-32x32.png',
    appleTouchIcon: '/images/icons/apple-touch-icon.png',
    icon192: '/images/icons/icon-192x192.png',
    icon512: '/images/icons/icon-512x512.png',
    manifestPath: '/site.webmanifest',
  },

  /** Google Analytics 4 (gtag.js) — production measurement ID (loaded by AnalyticsService). */
  googleAnalytics: {
    measurementId: 'G-2GK28J28HT',
  },

  /** Google Tag Manager container — loaded by AnalyticsService (single source of truth). */
  googleTagManager: {
    containerId: 'GTM-P7JL4252',
  },
};

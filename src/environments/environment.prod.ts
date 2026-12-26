import { sharedBrandingDefaults, productionPublicUrls } from './environment.common';

/**
 * Production build — must match institute branding in DB (`publicSiteUrl`, `publicApiUrl`, social).
 * Set `publicInstituteId` when you run multiple institutes from one build.
 */
export const environment = {
  production: true,
  publicInstituteId: '' as string,
  apiUrl: productionPublicUrls.apiUrl,
  siteUrl: productionPublicUrls.siteUrl,

  ...sharedBrandingDefaults,
};

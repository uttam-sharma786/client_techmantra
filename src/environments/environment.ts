import { sharedBrandingDefaults } from './environment.common';

const localDevUrls = {
  apiUrl: 'http://localhost:3013/api',
  siteUrl: 'http://localhost:4200',
} as const;

/**
 * Development — local API + site; branding shape matches production.
 * To test against the live API, point `apiUrl` at `productionPublicUrls.apiUrl`.
 */
export const environment = {
  production: false,
  publicInstituteId: '' as string,
  ...localDevUrls,

  ...sharedBrandingDefaults,

  /** Skip GA/GTM in local dev to keep reports clean (production uses IDs from environment.common). */
  googleAnalytics: {
    measurementId: '' as string,
  },
  googleTagManager: {
    containerId: '' as string,
  },
};

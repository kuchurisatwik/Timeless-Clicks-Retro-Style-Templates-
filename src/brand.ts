/**
 * brand.ts — Single source of truth for client-facing branding.
 *
 * To rebrand this app for a new client, change the values below.
 *
 * Native identity (installed app ID, store listing, release target) is
 * configured separately in these files:
 *   - package.json ............ build.appId, build.productName, build.publish
 *   - capacitor.config.ts ..... appId, appName
 *   - android/app/build.gradle  applicationId
 *   - android/app/src/main/res/values/strings.xml
 *   - electron/main.cjs ....... BrowserWindow title
 *   - index.html .............. <title>
 */
export const BRAND = {
  /** Full display name - home-screen heading and template watermark */
  name: 'Timeless Clicks',
  /** Editor top-bar label */
  studioName: 'Timeless Clicks Studio',
  /** Home-page hero headline */
  tagline: 'Turn Moments Into Timeless Stories',
  /** Watermark text injected onto every exported template */
  watermark: 'Timeless Clicks',
  /** localStorage key for favorited templates (kept stable to preserve saved data) */
  favoritesKey: 'timeless_favorites',
  /** localStorage key for recently used templates */
  recentKey: 'timeless_recent_templates',
} as const;

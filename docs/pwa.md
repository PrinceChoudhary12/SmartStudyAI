# Install Studora

Open Studora over HTTPS in Chrome on desktop or Android. Select **Install app** on the public home page or in Settings. Chrome also offers installation from its address bar or menu when supported. On iPhone or iPad, open the site in Safari, select **Share → Add to Home Screen**, enable **Open as Web App** if shown, and select **Add**. Browser menu wording can vary. Installation is optional and requires no app store.

Launch Studora from the app launcher or Home Screen. The app uses the existing account and theme settings in that browser profile. Because the manifest preserves `id: "/"`, `scope: "/"`, and `start_url: "/"`, existing installations upgrade in place without losing authentication sessions or Web Push subscriptions. On Android Chrome and iOS/iPadOS Home Screens, the OS may continue showing the previous launcher name/icon until the manifest cache refreshes or you remove and re-add the shortcut. Account permissions, eligibility and consent remain server-enforced.

## Offline and updates

The offline screen explains why signing in, saving study activity and asking the assistant require a connection. On reconnect, choose **Try again** to reopen the same address. An open page shows an offline notice without discarding unsaved form contents. Sync and AI requests use the regular authenticated API and require a network connection.

The service worker stores only an explicit build-time list of public, versioned assets and a public offline shell. Requests for sign-in, sign-out, API data, and any database or AI content use the network directly. Public assets are fetched without account cookies during installation. Document navigations use the network when available. A waiting update offers **Reload to update**. Save work before selecting it. The current and previous public asset generations allow open tabs to finish before old caches are removed.

## Local preview and verification

Start a disposable local PostgreSQL database with a name ending in `_test` and export its `DATABASE_URL`. Use the existing development PostgreSQL container or an isolated instance. Then run:

```sh
pnpm install --frozen-lockfile
pnpm --dir apps/api exec prisma generate
pnpm --dir apps/api exec prisma migrate deploy
pnpm build
node scripts/pwa-preview.mjs
```

Open [the local PWA preview](http://127.0.0.1:55470/). It binds to loopback and disables hosted AI and community. The development Vite server leaves service worker registration off. Run `pnpm test:browser` after building to test the production worker, offline navigation, auth isolation and updates.

The Render pilot and split Nginx topology serve `/sw.js` and `/manifest.webmanifest` with revalidation or no-store headers. Check these routes and readiness before deployment sign-off. Reverting to V10.0.0 leaves online navigation working through the older worker until the browser drops that registration or the user clears site data. The worker only supplies public offline content and does not affect API routing or authorization.

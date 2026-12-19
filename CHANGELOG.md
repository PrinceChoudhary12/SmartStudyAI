# Changelog

## [11.0.0] — Unreleased Candidate (`feature/premium-product-transformation`, PR #13)

### Brand & Visual Transformation

- Adopted **Studora** (_Study smarter. Achieve more._) as the approved product identity for the current project and pilot deployment (preserving repository name `SmartStudyAI`, pilot URL `https://smartstudy-ai-pilot.onrender.com`, and internal/database identifiers).
- Created original **Folio Crest** vector icon (`apps/web/public/brand/studora-mark.svg`) and full production icon suite (`favicon.ico`, `16×16`–`1024×1024`, `180×180` Apple Touch Icon, and safe-zone `192×192` / `512×512` maskable icons).
- Unified design tokens in `design-system.css` and `styles.css`: warm neutral surfaces (`#F7F6F2`), refined graphite dark mode (`#161817`), deep forest green primary (`#114B3E`), restrained radii/shadows, `prefers-reduced-motion` support, and balanced font weights (`400`/`500`/`600`).
- Redesigned public homepage (`PublicPage.tsx`), header/onboarding branding, and added a 5-item mobile bottom navigation bar (`Home`, `Calendar`, `Focus`, `Planner`, `More`) with safe-area padding.
- Preserved `manifest.webmanifest` `id: "/"`, `scope: "/"`, and `start_url: "/"` so existing PWA installations upgrade in place without losing sessions or Web Push subscriptions.

## [10.1.0] — Live Pilot Deployment (`3b124c3`, pending physical-device release gate)

- Added installable PWA shell, offline fallback (`/pwa/offline.html`), versioned public-asset service worker, and explicit **Reload to update** prompt.
- Added academic calendar, exam syllabus revision planner, quiet-hours-aware preferences, generic lock-screen Web Push, and privacy-redacted notifications.
- Added Cloudflare Workers Free cron probe (`deploy/academic-scheduler/`) with read-only Neon HTTP check (`academic_probe`), authenticated Render dispatch endpoint, atomic `FOR UPDATE SKIP LOCKED` claiming, and bounded retries.

## [10.0.0] — 2026-12-19

- Limited cloud pilot release on Render Free and Neon Free with administrator controls, strict environment validation, non-root containers, and owner-only hosted assistant.

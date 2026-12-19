# V11.0.0 Release Preparation — Premium Product Transformation

**Status:** Candidate on `feature/premium-product-transformation` (PR #13). **Not merged or deployed.**  
**Release Gate:** Held until V10.1.0 physical-device push acceptance is completed, final brand name is approved, and PR #13 CI checks are green.

## Brand Identity & Conflict Summary

- **Provisional identity:** `Studora` (_Study smarter. Achieve more._) — public checks show existing student/AI study apps using `Studora` (`studora.app`, `studora.in`, `studora.net`, Play Store, App Store).
- **Evaluated alternatives:**
  1. **Foliodesk** — Strongest overall fit with the Folio Crest icon; minor financial back-office overlap (`foliodesk.in`), clean in consumer study apps.
  2. **Klasis** — Short, memorable, 6 letters; minor similarity to `Klasssi`/`Klassly` in school-comms.
  3. **Verbena Study** — Cleanest app-store & trademark clearance among the candidates; slightly longer on mobile Home Screens.
  - _Higher-conflict candidates:_ `Acadence` (active Education ERP/LMS & assessment software), `Studiq` (confusable with India's major StudyIQ platform), `Learnfolio` (active investing education apps).
  - _Additional low-conflict options:_ `Foliaro`, `Klasen`, `Talenote`.

## Design System & App Icon

- **Folio Crest** (`apps/web/public/brand/studora-mark.svg`): Deep forest green (`#114B3E`) + ivory open folio (`#F7F6F2` / `#DCE8E3`) + sage progress bookmark (`#8BC9B6`), zero text, no baked rounded corners.
- **Generated assets:** `favicon.ico` (16/32/48), `favicon-16.png`, `favicon-32.png`, `icon-48..1024.png`, `apple-touch.png` (180×180), `maskable-192.png`, `maskable-512.png` (66% safe zone).

## PWA Update & Subscription Preservation

- `manifest.webmanifest` preserves `id: "/"`, `start_url: "/"`, and `scope: "/"` so existing installed PWAs upgrade in place without losing authentication sessions or Web Push subscriptions (`PushDevice` rows in PostgreSQL).
- `vite.config.ts` hashes `sw.js` and `publicFiles` into `BUILD.version`; existing tabs receive the non-intrusive **Reload to update** prompt.
- _Platform limitation:_ Android Chrome and iOS Home Screen shortcuts may cache the prior launcher name/icon until the OS refreshes the manifest or the user removes and re-adds the app.

## Deployment & Rollback Plan (Post-Approval)

1. Verify V10.1.0 physical-device push gate is closed and `v10.1.0` is tagged.
2. Apply approved final brand name (if replacing `Studora`) and merge PR #13 to `main` after green CI.
3. No database schema migration is required for V11.0.0 (`13/13` migrations unchanged).
4. Deploy the merged `main` commit SHA to `smartstudy-ai-pilot` (`srv-dcero9vf3r2c73eq8ka0`) via Render with `Auto-Deploy: Off`, preserving all existing Render environment variables, VAPID keys, and Cloudflare Worker bindings.
5. **Rollback:** Redeploy the last live `v10.1.0` commit SHA in Render; zero database rollback needed.

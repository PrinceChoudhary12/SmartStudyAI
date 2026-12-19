# Studora V11.0.0 — Premium Product Transformation (Candidate)

**Status:** Candidate on `feature/premium-product-transformation` (PR #13). **Not merged or deployed.**  
**Release Gate:** Held until V10.1.0 physical-device push acceptance is completed, final visual review is approved, and PR #13 CI checks are green.

## Approved Brand Identity & Naming Note

- **Approved name (current project & pilot):** `Studora` — _Study smarter. Achieve more._
- **Previously identified public conflicts:** Existing student/AI study apps also use `Studora` (`studora.app`, `studora.in`, `studora.net`, Play Store, App Store). Approval applies to the current project and pilot branding; legal trademark clearance and exclusive ownership are **not** claimed.
- **Preserved compatibility identifiers:** GitHub repository `SmartStudyAI`, pilot URL `https://smartstudy-ai-pilot.onrender.com`, manifest `id: "/"`, `scope: "/"`, `start_url: "/"`, and existing database/cookie/API identifiers remain unchanged.

## Design System & App Icon

- **Folio Crest** (`apps/web/public/brand/studora-mark.svg`): Deep forest green (`#114B3E`) + ivory open folio (`#F7F6F2` / `#DCE8E3`) + sage progress bookmark (`#8BC9B6`), zero text, no baked rounded corners.
- **Generated assets:** `favicon.ico` (16/32/48), `favicon-16.png`, `favicon-32.png`, `icon-48..1024.png`, `apple-touch.png` (180×180), `maskable-192.png`, `maskable-512.png` (66% safe zone).

## PWA Update & Subscription Preservation

- `manifest.webmanifest` preserves `id: "/"`, `start_url: "/"`, and `scope: "/"` so existing installed PWAs upgrade in place without losing authentication sessions or Web Push subscriptions (`PushDevice` rows in PostgreSQL).
- `vite.config.ts` hashes `sw.js` and `publicFiles` into `BUILD.version`; existing tabs receive the non-intrusive **Reload to update** prompt.
- _Platform limitation:_ Android Chrome and iOS Home Screen shortcuts may cache the prior launcher name/icon until the OS refreshes the manifest or the user removes and re-adds the app.

## Deployment & Rollback Plan (Post-Approval)

1. Verify V10.1.0 physical-device push gate is closed and `v10.1.0` is tagged.
2. Receive final visual approval on PR #13 and merge to `main` after green CI.
3. No database schema migration is required for V11.0.0 (`13/13` migrations unchanged).
4. Deploy the merged `main` commit SHA to `smartstudy-ai-pilot` (`srv-dcero9vf3r2c73eq8ka0`) via Render with `Auto-Deploy: Off`, preserving all existing Render environment variables, VAPID keys, and Cloudflare Worker bindings.
5. **Rollback:** Redeploy the last live `v10.1.0` commit SHA in Render; zero database rollback needed.

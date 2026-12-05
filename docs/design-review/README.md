# Relay Phase 5.1 design review

Relay uses a compact workspace shell, restrained typography, and Electric Pear
for primary actions and selected states. The landing page describes the actual
validation, gateway, quotas, and monitoring contracts. Its dashboard preview
is labeled as an interactive demo. The application screenshots use a separate
PostgreSQL schema, seeded fixture telemetry, and an ordinary NextAuth database
session. The screenshots contain masked identifiers and synthetic data.

| Desktop and mobile | Light | Dark |
| --- | --- | --- |
| Public landing page | [Light](landing-light.webp) | [Dark](landing-dark.webp) |
| Workspace dashboard | [Light](dashboard-light.webp) | [Dark](dashboard-dark.webp) |
| Mobile landing page | | [Dark](mobile-landing.webp) |
| Mobile dashboard | | [Dark](mobile-dashboard.webp) |
| Project management | | [Project](project-management.webp) |
| API key and usage history | | [API key](key-management.webp) |
| Gateway route editor | | [Gateway](gateway-configuration.webp) |
| Analytics and monitoring | | [Analytics](analytics.webp) · [Monitoring](monitoring.webp) |
| Console with a chart tooltip | | [Interactive hero](hero-interactive.webp) |
| Gateway, key, and alert simulations | | [Feature demonstrations](feature-demonstrations.webp) |
| Tablet | | [Landing](tablet-landing.webp) · [Dashboard](tablet-dashboard.webp) |

[Short Chromium recording of the public demos](relay-interactions.mp4)

## Design system

- Geist and Geist Mono variable WOFF2 fonts are self-hosted under the included
  SIL Open Font License. Next.js preloads the main font and loads mono when it is
  used. Titles use restrained negative tracking and metrics use tabular figures.
- Canvas, surface, elevated surface, border, control border, text, muted text,
  selection, accent, semantic status, spacing, motion, elevation, and radius
  tokens are defined in `src/app/globals.css`. Tailwind aliases reuse them across
  the existing views.
- The dark and light canvases use `#08090B` and `#FFFFFF`. Electric Pear
  `#D4E86B` pairs with `#08090B` on primary actions. Light chart and focus
  marks use `#65751C`, with darker `#596816` for selected text.
- Native dialogs, disclosure menus, form controls, tables, and links provide
  keyboard behavior. Shared components add focus styles, icons, tooltips,
  confirmations, one-time-credential display, alerts, skeletons, charts,
  status badges, pagination, and empty states. The command palette supports
  Ctrl/Command+K, arrows, Enter, and Escape. Long tables scroll in place.
- The system theme works through the media query. A pre-paint preference script
  restores manual selections. Motion is disabled for reduced-motion users.
- Sample contrast ratios from the palette include 18.27:1 and 17.72:1 for
  primary copy, 6.17:1 and 5.11:1 for secondary copy on representative surfaces,
  5.34:1 for light selected text, and 14.75:1 for the Pear action pairing.

Native controls and existing Lucide icons remain the application foundation.
Authenticated charts render on the server as SVG with a tabular data alternative.
The application keeps the
existing PostgreSQL aggregations, authentication, quota enforcement, and routing
protections. Profile editing uses an owner-filtered server action. Existing
credential settings are configured at issuance and preserved across rotation.

## Phase 5.1 interaction and motion

The hero is an HTML/React console with a distinct project selector, three
keyboard-navigable tabs, 24-hour, 7-day, and 30-day sample traffic, volume and
latency points, and a user-started stream. Pointer movement and tilt apply to
fine-pointer desktops, and the frame flattens for keyboard interaction. The
sample stream pauses on request, stops on view changes and after 12 events,
and does no work while the browser tab is hidden.

Below the fold, the demo loads as it approaches the viewport. Its gateway
visualization follows client, Relay, authorization, quota, and upstream.
An invalid key yields 403 without consuming quota. Once the three simulated
units are used, additional valid attempts yield 429. A separate credential
demo only creates `demo_` values in memory. The alert demo models a threshold
crossing with immediate feedback. Relay's production alert evaluator is
traffic-driven and gated by cooldowns, as described in the observability guide.
Production routes, credentials, and account information are outside the demos.

### Dependency decisions

- **GSAP 3.15.1**, including ScrollTrigger, provides the landing entrance and
  once-per-section scroll sequencing. It is loaded asynchronously on eligible
  screens. GSAP context cleanup reverts scroll triggers and translations.
  Relay uses the Standard no-charge license. [Official GSAP project](https://github.com/greensock/GSAP)
- **Radix Tabs 1.2.2** provides React 18-compatible keyboard tab semantics and
  selection. It is styled with Relay's theme tokens. [Radix Tabs documentation](https://www.radix-ui.com/primitives/docs/components/tabs)
- Magic UI's Animated Beam uses Motion. SmoothUI also offers an animation
  component layer. The linear gateway fixture uses finite CSS strokes along
  fixed connections to avoid adding a second animation runtime. Existing CSS
  covers feedback, dialogs, and workspace transitions. Lucide remains the
  icon family after comparing Hugeicons and Phosphor. [Magic UI](https://github.com/magicuidesign/magicui) · [SmoothUI](https://github.com/educlopez/smoothui)

### Production bundle comparison

| Route | Phase 5 | Phase 5.1 |
| --- | ---: | ---: |
| Landing | 98.7 kB | 114 kB |
| Dashboard | 96.2 kB | 96.3 kB |
| Project | 104 kB | 104 kB |
| Key details | 99.7 kB | 99.8 kB |

Figures are Next.js First Load JS. GSAP, ScrollTrigger, and the below-fold
demo load separately. The production dashboard keeps the existing analytics
service and gains no marketing JavaScript.

## Browser verification

Use Node 20 and Chromium. Set `RELAY_BROWSER_DATABASE_URL` to an isolated
PostgreSQL schema whose name starts with `relay_phase5_`. Initialize that schema
with `pnpm db:push` and run the production build. Provide an installed
`playwright-core` module using `RELAY_PLAYWRIGHT_MODULE` if it is outside
Node's resolution path. Set `RELAY_CHROMIUM` if Chromium is outside
`/usr/bin/chromium`. Set `RELAY_SCREENSHOT_DIR` to capture PNGs. An optional `RELAY_AXE_PATH`
points to an axe-core browser bundle, and `RELAY_VIDEO_DIR` records public
interactions when Playwright's FFmpeg executable is available.

```sh
node scripts/browser-smoke.cjs
```

The script starts a localhost production server and creates short-lived fixture
sessions in the isolated database. It exercises theme persistence, mobile menus,
keyboard search, tenant boundaries, form validation, credential disclosure,
confirmation, and analytics filters. The fixtures are cleaned up by owner ID.
It also tests the public console, local clipboard, quota and alert simulations,
chart tooltips, and zero requests to product API endpoints during the public
demo interactions. Landing and dashboard overflow checks cover 320, 360, 390,
430, 768, 1024, 1440, and 1920 px. The dark landing, light landing, and fixture
dashboard passed the selected axe-core WCAG A/AA rules. These are targeted
automation results, with Chromium as the tested browser.

Live GitHub OAuth, external gateway forwarding, and production database changes
are outside the browser verification.

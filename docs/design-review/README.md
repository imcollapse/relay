# Relay Phase 5 design review

Relay uses a compact workspace shell, restrained typography, and Electric Pear
for primary actions and selected states. The landing page describes the actual
validation, gateway, quotas, and monitoring contracts. Its dashboard preview
is labeled demonstration data. The application screenshots use a separate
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

Native controls and existing Lucide icons cover the interaction requirements.
No runtime UI, theme, animation, or charting libraries were added. Charts render
on the server as SVG with a tabular data alternative. The application keeps the
existing PostgreSQL aggregations, authentication, quota enforcement, and routing
protections. Profile editing uses an owner-filtered server action. Existing
credential settings are configured at issuance and preserved across rotation.

## Browser verification

Use Node 20 and Chromium. Set `RELAY_BROWSER_DATABASE_URL` to an isolated
PostgreSQL schema whose name starts with `relay_phase5_`. Initialize that schema
with `pnpm db:push` and run the production build. Provide an installed
`playwright-core` module using `RELAY_PLAYWRIGHT_MODULE` if it is outside
Node's resolution path. Set `RELAY_CHROMIUM` if Chromium is outside
`/usr/bin/chromium`. Set `RELAY_SCREENSHOT_DIR` to capture PNGs.

```sh
node scripts/browser-smoke.cjs
```

The script starts a localhost production server and creates short-lived fixture
sessions in the isolated database. It exercises theme persistence, mobile menus,
keyboard search, tenant boundaries, form validation, credential disclosure,
confirmation, and analytics filters. The fixtures are cleaned up by owner ID.
No product authentication bypass is introduced.

Live GitHub OAuth, external gateway forwarding, and production database changes
are outside the browser verification.

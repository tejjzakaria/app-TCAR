# Team Cargo management system: design export

This zip holds the design files behind the Team Cargo canvas, plus the logo files used in it.

Canvas: https://claude.ai/artifact/XMJ8irTBUMkP3ttzj9NSj6

## What's inside

```
design/      the design files, one per board, plus canvas.json (the board layout)
assets/      the logo files used in the designs
README.md    this file
```

## Opening the designs

The `.dc.html` files run inside Claude's design canvas, so opening them straight from disk in a browser won't display them properly. To view them:

- Open the canvas link above, or
- On the canvas, use Share › Export to save pages as PDF or images.

For developers, each file is plain HTML with inline styles. The markup, colours, spacing and copy are all readable, and the small script at the bottom of each file holds the sample data and interactions.

## Boards

| Board | Files |
|---|---|
| Sign in (light English, dark Dutch, mobile) | `Main`, `Dark`, `Mobile` |
| Dashboard | `Dashboard`, `DashboardDark` |
| Drivers | `Drivers`, `DriversDark` |
| Applications | `Applications`, `ApplicationsDark` |
| Partners | `Partners`, `PartnersDark` |
| Placements | `Placements`, `PlacementsDark` |
| Planning | `Planning`, `PlanningDark` |
| Documents | `Documents`, `DocumentsDark` |
| Hours | `Hours`, `HoursDark` |
| Invoicing | `Invoicing`, `InvoicingDark` |
| Reports | `Reports`, `ReportsDark` |
| Settings | `Settings`, `SettingsDark` |
| Shared parts | `Sidebar`, `Topbar` (header with Quick add), `Backdrop` (moving map) |

Each `…Dark` file shows its light page with `theme="dark"`. The colours for both themes are CSS variables at the top of each page's styles: `.tc { … }` for light and `.tc.dark { … }` for dark.

## Design basics

- **Fonts:** Unbounded for titles and big numbers, Inter for everything else, Geist Mono for small labels (all Google Fonts).
- **Brand greens:** #063A1F deep, #00773C, #00843F and #37B34A from the logo.
- **Accent:** lime #D4F25A with #1B2A06 text, used for the main buttons.
- **Status colours:** red for critical, amber for warnings, green for OK. They always come with an icon and a label, never colour alone.
- **Surfaces:** frosted glass panels over a moving Amsterdam route map.
- **Desktop size:** 1440 × 900. The sidebar stays fixed and the content area scrolls.

## Please note

- All names, numbers and dates in the app pages are **sample data**. The company details in Settings and on the sign-in page come from teamcargo.nl.
- Partner tiles show initials. Official partner logos aren't included.
- Images in the designs point to files stored with the canvas (`/_blob/...`). The same images are in `assets/`: `mark.png` is the cube mark and `logo-dark.png` is the full logo with light text for dark backgrounds.

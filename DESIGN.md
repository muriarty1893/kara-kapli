---
name: Hesap Defteri
description: A shop's ledger and receipt pad on the phone. The app is drawn as enamel street plates; its download site is a plain, Swiss-minimal page built around one green download button.
colors:
  cobalt: "#1d3c8f"
  cobalt-deep: "#132b6b"
  cobalt-ink: "#1a3787"
  cobalt-tint: "#dde6f7"
  on-cobalt-2: "#c9d6f5"
  green: "#1b6e3c"
  green-deep: "#14532d"
  green-tint: "#dcefe2"
  red: "#b8261c"
  red-tint: "#fbe4e1"
  mustard: "#e3a21a"
  mustard-ink: "#7a4e00"
  mustard-tint: "#fcefcf"
  pen: "#1b2f8f"
  ink: "#101a30"
  ink-2: "#34405a"
  ink-3: "#56627c"
  plate: "#ffffff"
  ground: "#edf1f7"
  rule: "#cbd4e3"
  rule-strong: "#9aa8c0"
  bezel: "#0c1322"
  night-ground: "#0c1322"
  night-ground-2: "#141d31"
  night-plate: "#18223a"
  night-rule: "#2a3754"
  night-ink: "#e8eef9"
  night-ink-2: "#bac5db"
  night-cobalt: "#1a3474"
  night-cobalt-ink: "#a9c0ff"
  night-green: "#86d9a2"
  night-green-fill: "#1f7a45"
  night-red: "#ff9a90"
  night-red-fill: "#c22f24"
  night-mustard: "#f2b544"
  site-cobalt: "#1d3c8f"
  site-cobalt-ink: "#162f73"
  site-cobalt-tint: "#e8edf8"
  site-green: "#15803d"
  site-green-press: "#116b33"
  site-green-tint: "#e7f4ec"
  site-red: "#b42318"
  site-red-tint: "#fbeceb"
  site-bg: "#f8fafc"
  site-surface: "#ffffff"
  site-ink: "#0f172a"
  site-ink-2: "#334155"
  site-ink-3: "#5b6b82"
  site-line: "#dbe2ec"
  site-muted: "#eef2f7"
typography:
  app-display:
    fontFamily: "Barlow, sans-serif"
    fontSize: "44px"
    fontWeight: 600
    lineHeight: "50px"
  app-headline:
    fontFamily: "Barlow, sans-serif"
    fontSize: "34px"
    fontWeight: 600
    lineHeight: "40px"
  title:
    fontFamily: "Barlow Condensed, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: "28px"
    letterSpacing: "0.6px"
  section:
    fontFamily: "Barlow Condensed, sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: "26px"
    letterSpacing: "0.8px"
  app-body:
    fontFamily: "Barlow, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: "26px"
  label:
    fontFamily: "Barlow, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "22px"
  amount:
    fontFamily: "Barlow, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: "25px"
    fontFeature: "tnum"
  tag:
    fontFamily: "Barlow Condensed, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: "17px"
    letterSpacing: "0.8px"
  site-display:
    fontFamily: "Atkinson Next, system-ui, sans-serif"
    fontSize: "clamp(38px, 9vw, 64px)"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  site-headline:
    fontFamily: "Atkinson Next, system-ui, sans-serif"
    fontSize: "clamp(30px, 6vw, 42px)"
    fontWeight: 800
    lineHeight: 1.15
  site-title:
    fontFamily: "Atkinson Next, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 800
    lineHeight: 1.15
  site-body:
    fontFamily: "Atkinson Next, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.6
  site-lede:
    fontFamily: "Atkinson Next, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.6
  site-button:
    fontFamily: "Atkinson Next, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 800
    lineHeight: 1.2
rounded:
  tag: "8px"
  sm: "10px"
  house-no: "12px"
  plate: "14px"
  dialog: "28px"
  site-button: "12px"
  site-download: "14px"
  site-card: "16px"
  site-final: "24px"
  site-device: "40px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
  site-s1: "8px"
  site-s2: "16px"
  site-s3: "24px"
  site-s4: "32px"
  site-s5: "48px"
  site-s6: "72px"
  site-s7: "104px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.plate}"
    typography: "{typography.label}"
    rounded: "{rounded.plate}"
    padding: "0 24px"
    height: "56px"
  button-green:
    backgroundColor: "{colors.green}"
    textColor: "{colors.plate}"
    typography: "{typography.label}"
    rounded: "{rounded.plate}"
    height: "56px"
  button-red:
    backgroundColor: "{colors.red}"
    textColor: "{colors.plate}"
    typography: "{typography.label}"
    rounded: "{rounded.plate}"
    height: "56px"
  button-outline:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.cobalt-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.plate}"
    height: "56px"
  input:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "12px 16px"
    height: "56px"
  chip:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.cobalt-ink}"
    rounded: "24px"
    padding: "0 16px"
    height: "48px"
  tag:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    padding: "3px 12px"
  site-download:
    backgroundColor: "{colors.site-green}"
    textColor: "{colors.site-surface}"
    typography: "{typography.site-button}"
    rounded: "{rounded.site-download}"
    padding: "12px 26px 12px 20px"
    height: "64px"
  site-button:
    backgroundColor: "{colors.site-cobalt}"
    textColor: "{colors.site-surface}"
    rounded: "{rounded.site-button}"
    padding: "10px 20px"
    height: "48px"
  site-card:
    backgroundColor: "{colors.site-bg}"
    textColor: "{colors.site-ink}"
    rounded: "{rounded.site-card}"
    padding: "24px"
  site-icon-badge:
    backgroundColor: "{colors.site-cobalt-tint}"
    textColor: "{colors.site-cobalt}"
    rounded: "12px"
    width: "48px"
    height: "48px"
  site-step-no:
    backgroundColor: "{colors.site-cobalt}"
    textColor: "{colors.site-surface}"
    rounded: "50%"
    width: "44px"
    height: "44px"
---

# Design System: Hesap Defteri

## Overview

Two surfaces, two jobs, one palette.

**The app** (React Native, `mobile/src/ui/theme.ts` and `components.tsx`) is the enamel street- and door-number plate: a cobalt shell, white plates with an inset keyline, colour used only to say what money is doing. Light is the shop counter in daylight; the dark scheme is the same plates at night, with the same jobs per colour. Density is low and type is large, sized for an older reader with thick fingers: 56px buttons, 18px body text, and the app honours the phone's font scale plus its own 1.17x "Çok büyük" setting.

**The download site** (`site/`, static HTML/CSS/JS on Vercel) is Swiss-minimal and flat: one highly legible typeface, a strict single column on phones and a 12-column feel on desktop, generous white space, flat cards with hairline borders and soft neutral shadows. It follows an app-store landing order: hero with a phone and the download button, features with icons, a screenshot row, the try-it receipt, three install steps, the privacy promise, questions, and a closing download box. It is light-only: it is opened on a phone in a daylit shop, from a WhatsApp link.

**Key Characteristics:**
- The same colour jobs on both surfaces: cobalt is the brand and links, green is money in and (on the site) the download action, red is borç and money out.
- App: Barlow for reading, Barlow Condensed for anything painted on a plate. Site: Atkinson Hyperlegible Next for everything; Barlow only inside the app's own receipt form shown on the site.
- Big, plain and slow: large type, 44-64px targets, one action per screen region.

## Colors

### App palette
- **Enamel Cobalt** (cobalt): the shell. Top bars, primary buttons, house-number plates, links, focus caret. Its deeper shade (cobalt-deep) is headings on light ground and the plate fill; Cobalt Ink (cobalt-ink) is cobalt as text on white.
- **Pine Green** (green): money in, paid. Green Tint fills quiet "in" chips and banners.
- **Signal Red** (red): borç, money out, delete. Never decoration.
- **Mustard** (mustard): due soon and credit (veresiye). Mustard Ink carries it as text on light ground.
- **Neutrals:** ink, ink-2, ink-3 for text; plate (white); ground (the pale daylight background); rule and rule-strong for hairlines; bezel for the night ground.
- **Ballpoint Blue** (pen): handwriting on the receipt only, never UI.

### Night (app only)
The night tokens keep every job and change only luminance: plates darken to night-plate on night-ground, text inverts to night-ink, cobalt deepens for fills and lifts to night-cobalt-ink for text, and green, red and mustard split into a light text tone and a saturated fill tone (night-green / night-green-fill, night-red / night-red-fill) so white-on-fill buttons keep their contrast.

### Site palette
Slate neutrals with the app's three meaning colours, tuned for WCAG AA on white.
- **Cobalt** (site-cobalt, site-cobalt-ink for hover and text, site-cobalt-tint for icon badges and the eyebrow pill): links, the "Kalemi al" button, step numbers, the privacy band.
- **Download Green** (site-green, site-green-press on hover): the download button and the small header button, nothing else except the tick marks in the hero list and the Tahsilat icon. White on it is 5.0:1.
- **Borç Red** (site-red, site-red-tint): only the Veresiye icon badge.
- **Neutrals:** site-bg (page), site-surface (bands and cards on bands), site-ink / site-ink-2 / site-ink-3 (text; ink-3 is 5.2:1 on the page), site-line (hairlines), site-muted (nav hover).

### Named Rules
**The One Job Rule.** Each hue has one meaning: cobalt is the brand, green is money in (and on the site the download), red is money out. A colour is never borrowed for decoration.

**The One Green Button Rule.** On the site, green means "download". The large green button appears in the hero, after the install steps and in the closing box; on phones a docked copy takes over once the hero's button has scrolled away, and the header's small button hides while the dock shows, so there is never more than one in view.

## Typography

### App
**Display/Body:** Barlow; **Plate lettering:** Barlow Condensed. Display (Barlow 600, 44/50) is the big balance figure; headline 34/40 and 26/32; title and section (Condensed 700, 24/28 and 21/26, +0.6-0.8px tracking) for screen titles; body 18/26; label (600, 18/22) for buttons; amount (600, 20/25, tabular) for money; tag (Condensed 600, 14/17) for small status tags.

**The Paint and Print Rule.** Condensed is for what is painted on a plate or a heading; regular Barlow is for everything read in sentences.

### Site
**Font:** Atkinson Hyperlegible Next (SIL OFL), self-hosted as one variable file per script (latin, latin-ext; weights 200-800). It was drawn for readers with low vision, its letters are hard to confuse, and latin-ext carries ç ğ ı İ ö ş ü and ₺.
- **Display** (800, clamp 38-64px, 1.15, -0.02em): the one hero headline.
- **Headline** (800, clamp 30-42px): section titles.
- **Title** (800, 20-22px): feature, step and question titles.
- **Lede** (400, 20px / 1.6, max 34ch) and **Body** (400, 18px / 1.6; 17px inside cards).
- **Button** (800, 20px) with a 14px meta line under it ("Android · 67 MB · Sürüm 1.6.1").
- Headings use `text-wrap: balance`, paragraphs `text-wrap: pretty`.

**The Tabular Money Rule.** Every amount in the app uses tabular figures so columns of lira line up like a ledger.

## Layout

**App:** a single column of plates on ground, 16px side padding, rows of at least 72px, spacing on a 4px scale (4, 8, 12, 16, 24, 32, 48). Controls are 56px tall (48 compact, 44 dense); touch targets never drop below 44px.

**Site:** mobile first, content width 1120px, side padding 20px (32px from 560px). Sections are 72px apart (site-s6); the hero and closing box get 104px. Breakpoints:
- **< 560px:** one column. Feature cards are compact rows (icon left, title and text right). The phone sits under the hero copy. A docked download bar slides up at the bottom.
- **≥ 560px:** features in two columns of stacked cards.
- **≥ 760px:** the header nav appears; screenshot pager buttons appear; install steps go to three columns; privacy facts to two; the dock is gone.
- **≥ 1000px:** the hero splits 1.15 : 0.85 (copy left, phone right); features run four across; the try-it section puts its heading and tools (sticky) beside the receipt.
- The screenshot row scrolls sideways (scroll-snap) at every width, aligned to the content edge, 240px per phone.

## Elevation & Depth

**App:** plates carry depth through Android elevation 3 (1 for quiet plates and lists), with a neutral downward shadow (offset 0 4, radius 10, opacity .25).

**Site:** flat first. Cards and steps sit on hairline borders with no shadow. Two soft neutral shadows only:
- **Shadow** (`0 1px 2px rgba(15,23,42,.06), 0 8px 24px rgba(15,23,42,.06)`): screenshots and the closing box.
- **Lift** (`0 2px 4px rgba(15,23,42,.08), 0 16px 40px rgba(15,23,42,.12)`): the hero phone and the writable receipt.
- The download button carries a faint green glow under it (`0 6px 18px rgba(21,128,61,.28)`), the one coloured shadow, reserved for the one action.

## Shapes

**App:** enamel plates have 14px corners and a 1.5px white inset keyline 4px in from the edge; mounted plates may show four screw heads. House-number plates 12px; inputs 10px; dialogs 28px; chips are full pills.

**Site:** buttons 12px, the download button 14px, cards and questions 16px, the closing box 24px, phone frames 40px outer / 30px screen, screenshots 24px with a 6px bezel, step numbers and pager buttons are circles, the eyebrow is a pill.

## Components

### App
- **Buttons:** tactile enamel, 56px, plate corners. Primary is cobalt with a white label and keyline; green and red variants only for money in and money out. Outline is white with a 2px cobalt (or red) border.
- **Chips:** 48px pills, 2px border; compact 40px.
- **Plate containers:** rounded 14px, plate or cobalt-deep/green/red fill, inset keyline, elevation 3. No generic cards.
- **Inputs:** 56px, 2px border, 10px corners; focus turns the border cobalt, error red.
- **Navigation:** a cobalt top bar (64px) with white titles in plate lettering.

### Site
- **Download button (signature):** green, 64px tall (56px in the dock), download icon at 28px, "Uygulamayı indir" over a meta line filled from the GitHub API (it falls back to "Android · ücretsiz"). Every copy links to the fixed-name APK (`releases/latest/download/HesapDefteri.apk`), so it works without the API. Hover darkens to site-green-press and deepens the glow; active sinks 1px.
- **Header:** sticky, translucent site-bg with blur and a hairline under it; app icon and name left, text nav (≥760px), small green "İndir" right.
- **Eyebrow pill:** cobalt-tint fill, cobalt-ink text, 15px bold.
- **Tick list:** 2x2 grid of short promises, each with a green check icon.
- **Feature card:** site-bg on the white band, 1px site-line border, 48px icon badge (cobalt tint; red tint for Veresiye, green tint for Tahsilat), title and text. Hover (pointer devices) darkens the border only.
- **Screenshot row:** phones in a 6px bezel with captions under them; 48px round prev/next buttons (disabled at the ends) from 760px; keyboard focusable.
- **Try-it receipt:** the app's own form (`img/fis-form.svg`, Barlow) on a white sheet with the lift shadow; "Kalemi al" toggles writing (a 3px cobalt outline shows it is on), 48px ink-dot radios, ghost buttons for Geri al and Temizle; a dark hint sits on the sheet until the pen is taken.
- **Install steps:** white cards with a 44px cobalt number circle, title and text, followed by a download button and the update note.
- **Privacy band:** full-width cobalt section, white heading, four translucent-white fact cards with light icons.
- **Questions:** native `<details>` cards, 60px summary rows with a chevron that turns when open.
- **Closing box:** centred white card with the app icon, heading, one line and the download button.
- **Dock (phones):** fixed bottom bar with a full-width download button, safe-area padded, shown only while neither the hero's button nor the closing box is on screen.
- **Icons:** Lucide (ISC), inline SVG sprite, 22px at 2px stroke, `currentColor`, always `aria-hidden` next to a text label. No emoji.

**The Sample Label Rule.** Any app screen shown outside the app shows sample data and says so next to it ("Görüntüdeki isimler ve tutarlar örnektir.").

## Do's and Don'ts

### Do:
- **Do** give every colour one job: cobalt brand, green money in (and download on the site), red money out and borç, mustard due and credit (app).
- **Do** keep reading text at 18px or more (17px inside cards) and targets at 44px or more (48px for site controls, 56px for app buttons).
- **Do** keep a visible focus ring (3px cobalt outline on the site, white on the cobalt band) and respect `prefers-reduced-motion`.
- **Do** keep handwriting (pen blue, red for annotations) on paper only.
- **Do** label sample data next to any screenshot.
- **Do** keep the site light-only; carry the night scheme only inside the app.

### Don't:
- **Don't** use green or red for decoration, or for an action unrelated to money or downloading.
- **Don't** show two green download buttons in one view.
- **Don't** set body text in Barlow Condensed in the app, or bring Barlow back into the site's own text.
- **Don't** use coloured shadows other than the download button's glow.
- **Don't** add claims to the site that the app does not back (ratings, user counts, store badges).

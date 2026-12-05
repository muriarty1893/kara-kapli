---
name: Hesap Defteri
description: A shop's ledger and receipt pad on the phone, drawn as enamel street plates on a shop counter.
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
  ink-3-counter: "#4b5772"
  plate: "#ffffff"
  ground: "#edf1f7"
  wall: "#e2e8f2"
  counter: "#c9d2e0"
  counter-deep: "#b7c2d4"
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
typography:
  display:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "clamp(2.6rem, 9.5vw, 5.4rem)"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "0.005em"
  headline:
    fontFamily: "Barlow Condensed, Barlow, sans-serif"
    fontSize: "clamp(2.2rem, 6vw, 3.4rem)"
    fontWeight: 700
    lineHeight: 1.02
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
  plate-word:
    fontFamily: "Barlow Condensed, sans-serif"
    fontSize: "clamp(2.6rem, 10vw, 3.4rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.02em"
  body:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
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
  handwriting:
    fontFamily: "Caveat, cursive"
    fontSize: "21px"
    fontWeight: 600
rounded:
  paper: "3px"
  tag: "8px"
  sm: "10px"
  house-no: "12px"
  plate: "14px"
  dialog: "28px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
  gutter: "clamp(16px, 4vw, 40px)"
  section: "clamp(56px, 10vw, 112px)"
components:
  plate-download:
    backgroundColor: "{colors.green}"
    textColor: "{colors.plate}"
    typography: "{typography.plate-word}"
    rounded: "{rounded.plate}"
    padding: "16px 26px"
  plate-sign:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.plate}"
    rounded: "{rounded.plate}"
    padding: "26px clamp(22px, 5vw, 40px)"
  house-no:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.plate}"
    rounded: "{rounded.house-no}"
    width: "76px"
    height: "64px"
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
  tool-button:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.cobalt}"
    rounded: "{rounded.house-no}"
    padding: "0 20px"
    height: "48px"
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
  sample-tag:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    padding: "6px 10px"
  paper:
    backgroundColor: "{colors.plate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.paper}"
    padding: "30px clamp(18px, 5vw, 40px) 26px"
---

# Design System: Hesap Defteri

## Overview

**Creative North Star: "The Enamel Plates on the Shop Counter"**

One world spans two surfaces. The native app (React Native, `mobile/src/ui/theme.ts` and `components.tsx`) is the enamel street- and door-number plate: a cobalt shell, white plates with an inset keyline, colour used only to say what money is doing. The download site (`site/`) is the same world seen from above: a blue-grey laminate counter with the app's objects lying on it, a black ledger, a receipt pad written in blue ballpoint, enamel plates with white rims and screw heads, all lit from overhead so each object casts a soft shadow on the counter.

Light is the shop counter in daylight; the app's dark scheme is the same plates at night, with the same jobs per colour. The site is light-only (`color-scheme: light`): it is opened on a phone in a daylit shop, from a WhatsApp link. Density is low and type is large, sized for an older reader with thick fingers: 56px buttons in the app, 48px controls on the site, 18-19px body text, and the app honours the phone's font scale plus its own 1.17x "Çok büyük" setting.

Objects are things a shopkeeper owns, never abstract cards. A list of features is a printed receipt; install steps hang on house-number plates; the privacy promise is a sign with a printed notice under it; screenshots are phones lying on the counter.

**Key Characteristics:**
- Cobalt shell, pine green for money in, signal red for borç and money out, mustard for due and credit; nothing else carries colour.
- Barlow for reading, Barlow Condensed for anything painted on a plate.
- Physical objects with a single overhead light: soft, downward, neutral shadows.
- Enamel plate grammar: 14px corners, white rim or inset keyline, optional four screw heads.
- Large, slow, plain: big type, big targets, one action per plate.

## Colors

A small enamel-paint palette on cool blue-grey neutrals, where each hue has exactly one meaning.

### Primary
- **Enamel Cobalt** (cobalt): the shell. App top bars, primary buttons, the site's counter front edge, sign plates, house-number plates, links, focus caret and text selection. Its deeper shade (cobalt-deep) is headings on light ground, the plate fill in the app, the front edge's inset lip and the footer. Cobalt Ink (cobalt-ink) is cobalt as text on white.

### Secondary
- **Pine Green** (green): money in, paid, and the download plate. The İNDİR plate is the only green object on the site; the receipt's total is green because it is a sum of what you keep. Green Tint fills quiet "in" chips and banners in the app.

### Tertiary
- **Signal Red** (red): borç, money out, delete. On the site it appears only as ink: the ledger's ribbon, the red note and arrow on the receipt pad. Never a call to action.
- **Mustard** (mustard): due soon and credit (veresiye). Also the site's keyboard focus ring, the one place it is used outside money meaning, chosen because it reads against cobalt, green and the counter alike. Mustard Ink carries mustard as text on light ground.

### Neutral
- **Ledger Black** (ink): primary text and the closed ledger; ink-2 secondary text; ink-3 tertiary text. On the counter the site darkens ink-3 (ink-3-counter) so small text stays legible on grey laminate.
- **Enamel White** (plate): plates, paper, receipts, plate rims and screw heads.
- **Counter Laminate** (counter): the site's ground, overlaid with a faint fractal-noise fleck; counter-deep is its shade. **Wall** (wall) is the strip behind the counter carrying the name plate. The app's daylight **Ground** is a paler cousin.
- **Rules** (rule, rule-strong): hairlines and the dashed tear lines between receipt rows.
- **Phone Bezel** (bezel): the black glass around every screenshot, identical to the app's night ground.
- **Ballpoint Blue** (pen): handwriting on paper only, never UI.

### Night (app only)
The night tokens keep every job and change only luminance: plates darken to night-plate on night-ground, text inverts to night-ink, cobalt deepens for fills and lifts to night-cobalt-ink for text, and green, red and mustard split into a light text tone and a saturated fill tone (night-green / night-green-fill, night-red / night-red-fill) so white-on-fill buttons keep their contrast.

### Named Rules
**The One Job Rule.** Each hue has one meaning: cobalt is the shell, green is money in, red is money out, mustard is due. A colour is never borrowed for decoration; if a thing is not about money, it is cobalt or neutral.

**The Single Green Plate Rule.** On a persuasion surface the green plate is the download action and appears once per viewport (the hero front edge, repeated only at the closing edge).

## Typography

**Display Font:** Barlow Condensed (with Barlow, sans-serif)
**Body Font:** Barlow (with system-ui, sans-serif)
**Handwriting:** Caveat, only for ink on paper

**Character:** A grotesque cut from road signs and plate lettering. Condensed 700 is the paint on the plate; regular Barlow is the printed word under it. Figures are tabular everywhere money appears.

### Hierarchy
- **Display** (Condensed 700, clamp 2.6-5.4rem, 1.02): the site's one headline, cobalt-deep, balanced, max 13ch on phones. The app's display (Barlow 600, 44/50) is the big balance figure.
- **Headline** (Condensed 700, clamp 2.2-3.4rem, 1.02): site section titles. In the app, Barlow 600 at 34/40 and 26/32.
- **Title / Section** (Condensed 700, 24/28 and 21/26, +0.6-0.8px tracking): screen titles and section heads painted as plate lettering.
- **Plate word** (Condensed 700 uppercase, clamp 2.6-3.4rem, +0.02em): the single word on an action plate (İNDİR).
- **Body** (Barlow 400, 1.1875rem / 1.5 on the site; 18/26 in the app): all reading text, measure 46-68ch.
- **Label** (Barlow 600, 18/22): button and control text, sentence case.
- **Amount** (Barlow 600, 20/25, tabular): money figures in lists.
- **Tag** (Condensed 600, 14/17, +0.8px): small status tags in the app.
- **Handwriting** (Caveat 600, 21px): what a person wrote on the receipt pad, in pen blue or red.

### Named Rules
**The Paint and Print Rule.** Condensed is for what is painted on a plate or a heading; regular Barlow is for everything read in sentences. Never set paragraphs in Condensed, never set a plate word in regular.

**The Tabular Money Rule.** Every amount uses tabular figures so columns of lira line up like a ledger.

## Layout

The app is a single column of plates on ground, 16px side padding, rows of at least 72px, spacing on a 4px scale (4, 8, 12, 16, 24, 32, 48). Controls are 56px tall (48 compact, 44 dense); touch targets never drop below 44px.

The site is a counter top. On phones (390 wide) the headline sits at the top, the counter below it holds the ledger, receipt pad and phone as absolutely placed, slightly rotated objects, and the cobalt front edge carrying the download plate closes the first viewport. Side gutters are clamp(16px, 4vw, 40px); sections are separated by clamp(56px, 10vw, 112px). From 760px the objects take fixed widths and the wall nav appears; from 1000px the headline runs the full width, the hero objects grow on clamp-based widths and overlap along the counter (ledger from 10%, receipt pad from 27%, phone from 50%, sample tag at right 9%), and the front edge lays the plate and its note side by side; from 1100px the sections lie as papers side by side in a two-column grid of up to 590px each, and the screenshot row becomes five phones laid along the counter with a 22px gap and no overlap, tilted alternately -4° and 4° (the middle one -2°) with small vertical offsets, each name tag centred under its phone. Below that, screenshots are a horizontal scroll-snap row.

## Elevation & Depth

Both surfaces use real shadow, because everything is an object under a light. The light is overhead: shadows fall straight down (no x offset), neutral blue-black (rgb 10,13,20 on the site; ink in the app light scheme, black at night), always two layers, a soft wide one and a tight contact one. Heavier objects cast deeper shadows: the phone more than the ledger, the ledger more than paper. Plates carry their depth in the app via Android elevation 3 (1 for quiet plates and lists).

### Shadow Vocabulary
- **Paper** (`0 16px 26px rgba(10,13,20,.22), 0 2px 4px rgba(10,13,20,.18)`): receipts, notices, the writable sheet.
- **Plate** (`0 8px 16px rgba(0,0,0,.3), 0 2px 3px rgba(0,0,0,.25)`): enamel plates on the cobalt edge; house numbers use the same at 14px blur.
- **Ledger** (`0 14px 22px rgba(10,13,20,.34), 0 3px 6px rgba(10,13,20,.3)`): the black ledger.
- **Tag** (`0 6px 10px rgba(10,13,20,.22)`): small paper tags lying on the counter, such as the sample-data tag.
- **Phone** (`0 22px 34px rgba(10,13,20,.42), 0 4px 8px rgba(10,13,20,.3)`): the phone on the counter; screenshots use 16px/24px at .32.
- **App plate** (offset 0 4, radius 10, opacity .25; elevation 3): every app plate and filled button.

### Named Rules
**The Overhead Light Rule.** Shadows fall straight down and are never coloured. Lifting an object (hover) lengthens its shadow and raises it 1-2px; pressing it shortens the shadow and sinks it 1px.

## Shapes

Enamel plates have 14px corners (radius plate) and a white edge: on the site a 3px solid white rim, in the app a 1.5px white inset keyline 4px in from the edge. Mounted plates show four screw heads (6px translucent-white dots) at the corners. House-number plates are 12px; inputs 10px; dialogs 28px; chips are full pills. Paper is almost square-cornered (3px) and lies a degree off true (rotations of -0.6° to 4°); the receipt's top edge is scalloped where it was torn from the roll. The ledger is a rounded book with a darker spine and a red ribbon.

## Components

### Buttons
Tactile enamel: a plate you press.
- **Shape:** plate corners (14px), 56px tall in the app, 48px tools on the site (12px corners).
- **Primary:** cobalt fill, white label, white inset keyline, elevation 3 (1 when pressed). Green and red variants are the same plate in pine green and signal red, used only when the action is money in or money out.
- **Outline / Text / Danger:** white plate with a 2px cobalt (or red) border and cobalt-ink text; text buttons are bare.
- **Site tools:** white with a 2px cobalt border and cobalt text; the pen toggle inverts to filled cobalt when off. Hover lifts 1px; disabled is 45% opacity.
- **Focus:** 3px mustard outline, 3px offset.

### Download Plate (signature)
The pine-green enamel plate with a 3px white rim and four screws, carrying İNDİR in condensed uppercase on the left and Android, size and version on the right in a pale green. It sits on the cobalt front edge of the counter. Hover lifts 2px, lightens the green slightly and lengthens the shadow; active sinks 1px.

### Chips
- **Style:** 48px pills, 2px border, white plate; selected chips fill with the plate tone. Compact chips are 40px with a 1.5px border.

### Cards / Containers
There are no generic cards. Containers are named objects:
- **Plate** (app): rounded 14px, plate or cobalt-deep/green/red fill, inset keyline, optional screws, elevation 3.
- **Paper** (site): white, 3px corners, a slight rotation, the paper shadow, dashed rule-strong separators between rows, a 2px ink rule above totals.
- **Sign plate** (site): cobalt plate with white rim and screws holding a white heading, with a printed paper notice laid under it.

### Inputs / Fields
- **Style:** 56px tall, 2px border, 10px corners, white plate, 16px horizontal padding.
- **Focus:** the rule-strong border shifts to cobalt (night-cobalt-ink at night).
- **Error:** the border turns signal red.

### Navigation
App: a cobalt top bar (64px) with white titles in plate lettering. Site: the wall strip, pale blue-grey with a strong bottom rule, holding the app icon and the name in condensed cobalt-deep; the text nav (Barlow 600, ink-2, underline on hover) appears from 760px.

### House-Number Plate
A 76 x 64 cobalt plate with a white 3px rim and 12px corners carrying a step number in condensed 700. Used for ordered steps.

### Phone on the Counter
Screenshots sit in an 8px black bezel at 22px corners with the phone shadow; on the hero the phone is rotated about 3°. A white tag with a 2px ink border names what each screen shows.

### Sample-Data Tag
A white paper tag with a 2px ink border and 8px corners, bold ink text at 1.35 line height, the small tag shadow, and a slight tilt. On phones it is a small tag tilted -4° on the phone's corner reading "Örnek veriler". From 1000px it becomes a larger tag lying beside the phone at right 9%, tilted 5°, with a second line in ink-2 ("Ekrandaki isimler ve tutarlar örnektir.").

**The Sample Label Rule.** Any app screen shown outside the app shows sample data and carries a visible sample label next to it, written on paper (a tag), never hidden in small print or alt text.

### Hero Receipt Pad
The receipt pad on the counter is a link to the writable sheet. Its printed form is filled in pen blue. A note in red ink ("Siz de yazın") and a hand-drawn red arrow (1.6px round-capped stroke) point the reader to it. Red ink is for annotations written on paper. Hover lengthens the pad's drop shadow.

### Writable Receipt Pad
The app's own receipt form as a sheet of paper that takes handwriting in ballpoint blue, black or red (48px ink-dot radios, cobalt ring when chosen). While writing is on, the sheet carries a 3px cobalt outline.

## Do's and Don'ts

### Do:
- **Do** give every colour one job: cobalt shell, green money in, red money out and borç, mustard due and credit.
- **Do** draw containers as objects a shopkeeper owns (plate, receipt, ledger, notice, phone) with 14px plate corners and a white rim or inset keyline.
- **Do** light everything from directly above: two-layer, neutral, downward shadows (see Elevation), heavier objects casting deeper ones.
- **Do** set painted words in Barlow Condensed 700 and reading text in Barlow at 18px or more, with tabular figures for money.
- **Do** keep targets at 48px or more (56px for app buttons) and keep the 3px mustard focus ring.
- **Do** keep handwriting (Caveat, pen blue, red for annotations) on paper only.
- **Do** put a visible paper sample label beside any app screen that shows sample data.
- **Do** keep the site light-only; carry the app's night scheme only inside the app.

### Don't:
- **Don't** use green, red or mustard for decoration or for an action unrelated to money; red is never a call to action.
- **Don't** use coloured or glowing shadows, or shadows that fall sideways.
- **Don't** set body text in Condensed, or a plate word in regular Barlow.
- **Don't** put more than one green download plate in a viewport.
- **Don't** introduce a generic card grid; a group of facts is a printed notice or a receipt.

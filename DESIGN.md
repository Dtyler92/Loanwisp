# Loanwell design

Loanwell is an iPhone-first calculator that feels calm enough for a consequential decision and dense enough to be useful.

## Visual system
- **Palette:** warm parchment (`#F5F0E7`), ivory cards, terracotta accent, and a cocoa dark mode. Color is never the only state cue.
- **Type:** system font, scalable text, short labels, and a large monthly-payment centerpiece. No fixed-height text containers.
- **Shape:** 14–22 pt radii, hairline borders, restrained shadow, and 44 pt minimum controls.
- **Layout:** one readable column up to 660 px. Results follow inputs and update immediately. The persistent bottom bar contains exactly two tabs: Mortgage and Loans.

## Interaction and accessibility
- Forms sit in a keyboard-avoiding root and the scroll view keeps taps active while editing.
- Inputs have accessibility labels, validation uses text as well as color, tabs expose selected state, and charts include a spoken summary.
- Light/dark themes have deliberate contrast. Layouts wrap metrics and action controls instead of clipping at larger Dynamic Type sizes.
- The adaptive test-ad region is below all calculations/actions, above neither controls nor navigation, and receives no financial values.

## Product boundaries
All calculations, charts, schedules, and text sharing are Free. Free stores three local scenarios. Lifetime Pro removes ads and adds unlimited saves, 2–3 plan comparison, and on-device PDF export. No account, backend, or remote financial-data transmission exists.

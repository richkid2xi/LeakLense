# Font Provenance and Licenses

All fonts used for static Open Graph (OG) image generation are open-source fonts licensed under the SIL Open Font License, Version 1.1 (OFL).

## 1. Instrument Serif
- **File**: `InstrumentSerif-Regular.ttf`
- **Source**: Google Fonts repository (`google/fonts/ofl/instrumentserif`)
- **Designer**: Instrument & Rodrigo Fuenzalida
- **License**: SIL Open Font License 1.1 (`InstrumentSerif-OFL.txt`)
- **Format**: Static TrueType (TTF)

## 2. Inter
- **Files**: `Inter-Regular.otf`, `Inter-Medium.otf`
- **Source**: Rasmus Andersson's official release (Release v4.1, `rsms/inter`)
- **Designer**: Rasmus Andersson
- **License**: SIL Open Font License 1.1 (`Inter-OFL.txt`)
- **Format**: Static OpenType (OTF)

## 3. JetBrains Mono
- **Files**: `JetBrainsMono-Regular.ttf`, `JetBrainsMono-Medium.ttf`
- **Source**: JetBrains official repository (`JetBrains/JetBrainsMono`)
- **Designer**: Philipp Nurullin, Konstantin Bulenkov, JetBrains
- **License**: SIL Open Font License 1.1 (`JetBrainsMono-OFL.txt`)
- **Format**: Static TrueType (TTF)

## Build Isolation
OG image rendering operates with `loadSystemFonts: false` in `@resvg/resvg-js`, ensuring zero dependency on host OS fonts and guaranteed reproducible output across Windows, macOS, and Linux CI runners.


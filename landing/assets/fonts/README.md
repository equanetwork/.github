# R31 self-hosted font comparison assets

Downloaded 2026-10-29 from the official Google Fonts CSS API and its `fonts.gstatic.com` asset URLs. The accompanying licenses are unmodified SIL Open Font License 1.1 notices from the official Google Fonts repository. These are the provider's Latin WOFF2 subsets, not locally modified fonts. Runtime CSS uses only relative local URLs.

The original Archivo and JetBrains Mono files remain in `../../../assets/fonts/` and are reused by the comparison. The EQUA wordmark and modeled token lettering keep Archivo. Sizes and line-heights retain the existing site tokens; only font families, supported display weights, tracking and normal font width vary in the comparison.

## Presets

| Key | Display | Body | Eyebrows and data |
| --- | --- | --- | --- |
| baseline | Archivo, original settings | Archivo | JetBrains Mono |
| grotesk | Space Grotesk | Inter | JetBrains Mono |
| rounded | Manrope | Manrope | JetBrains Mono |
| editorial | Instrument Serif, regular 400 | Inter | JetBrains Mono |

The editorial headings explicitly disable synthetic styles; Instrument Serif regular is not artificially bolded. Baseline leaves existing heading weight, width, size, tracking and line-height declarations untouched.

## Sources and files

- **Instrument Serif**: `instrument-serif-latin-400.woff2`, 21,032 bytes, normal weight 400. [Official repository](https://github.com/google/fonts/tree/main/ofl/instrumentserif), [license](https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentserif/OFL.txt), [WOFF2 source](https://fonts.gstatic.com/s/instrumentserif/v5/jizBRFtNs2ka5fXjeivQ4LroWlx-6zUTjg.woff2). Local license: `instrument-serif-OFL.txt`.
- **Inter**: `inter-latin-variable.woff2`, 48,256 bytes, normal weight 100 900. [Official repository](https://github.com/google/fonts/tree/main/ofl/inter), [license](https://raw.githubusercontent.com/google/fonts/main/ofl/inter/OFL.txt), [WOFF2 source](https://fonts.gstatic.com/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2). Local license: `inter-OFL.txt`.
- **Manrope**: `manrope-latin-variable.woff2`, 24,532 bytes, normal weight 200 800. [Official repository](https://github.com/google/fonts/tree/main/ofl/manrope), [license](https://raw.githubusercontent.com/google/fonts/main/ofl/manrope/OFL.txt), [WOFF2 source](https://fonts.gstatic.com/s/manrope/v23/xn7gYHE41ni1AdIRggexSg.woff2). Local license: `manrope-OFL.txt`.
- **Space Grotesk**: `space-grotesk-latin-variable.woff2`, 22,288 bytes, normal weight 300 700. [Official repository](https://github.com/google/fonts/tree/main/ofl/spacegrotesk), [license](https://raw.githubusercontent.com/google/fonts/main/ofl/spacegrotesk/OFL.txt), [WOFF2 source](https://fonts.gstatic.com/s/spacegrotesk/v22/V8mDoQDjQSkFtoMM3T6r8E7mPbF4Cw.woff2). Local license: `space-grotesk-OFL.txt`.

Total new WOFF2 payload: 116,108 bytes. `sources.json` records the CSS request, exact source URLs, Unicode ranges and SHA-256 hashes. No font files are fetched remotely by the preview.

## Loading descriptors

Load only the selected preset before changing `data-font-combo`; this prevents fallback metrics from shifting the card during the coin transition. Suggested `document.fonts.load` descriptors:

- baseline: `700 16px Archivo`, `400 16px Archivo`, `400 16px "JetBrains Mono"`.
- grotesk: `700 16px "Space Grotesk"`, `400 16px Inter`, `650 16px "Space Grotesk"`.
- rounded: `700 16px Manrope`, `400 16px Manrope`, `650 16px Manrope`.
- editorial: `400 16px "Instrument Serif"`, `400 16px Inter`.

If using `<link rel="preload">`, use `as="font" type="font/woff2" crossorigin` with the relative WOFF2 path. These requests require no credential or remote origin.

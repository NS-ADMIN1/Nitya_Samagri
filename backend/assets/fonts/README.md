# backend/assets/fonts

Fonts for the files the API draws itself: the Pandit QR card (PNG and PDF)
and the Pandit payout statement (PDF). They are read from disk at run time,
so the server never depends on system fonts.

| File                       | Used for                                     |
| -------------------------- | -------------------------------------------- |
| `Inter-Regular.otf`        | Body text; has the ₹ sign                    |
| `Inter-SemiBold.otf`       | Headings, amounts, Pandit ID                 |
| `CrimsonText-SemiBold.ttf` | "Scan to Shop" title and the Pandit's name   |

Licence: SIL Open Font License 1.1 — see `OFL.txt`. Keep that file with the fonts.

The logo images the card and statement use are in `../brand/` (copies of
`apps/panditji_DashBoard/public/brand/`).

Names written in Devanagari are not in these fonts; add a Devanagari font
(e.g. Noto Sans Devanagari) here if Pandit names will be entered in Hindi.

import type { Config } from "tailwindcss";

// Pandit Partner Portal palette — the Nitya Samagri brand (navy + gold on
// off-white, same values as apps/web and apps/admin) plus saffron for
// highlights, as in the approved design. lib/theme.ts holds the few values
// needed in JS, and app/globals.css the CSS variables. Change all three together.
const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        navy:     { DEFAULT: "#071C42", soft: "#12306A", hover: "#0E2F6B" },
        gold:     { DEFAULT: "#D6AF43", dark: "#C99F2F", ink: "#7D5F0C", soft: "#FBF3DC" },
        // Saffron: fills and highlights. Use `saffron-ink` for saffron text
        // on white (4.5:1 contrast); plain saffron is too light for text.
        saffron:  { DEFAULT: "#F28C28", dark: "#E07A14", ink: "#B4530A", soft: "#FFF3E6", line: "#F7D6B0" },
        offwhite: "#F8F8F5",
        mist:     "#F1F2F4",
        line:     "#E4E5E8",
        field:    "#C9CCD3", // input borders
        slate:    "#4A5470", // secondary text
        muted:    "#5D6580", // small labels
        // Status colours (commission, order and payout badges)
        pending:  { DEFAULT: "#7A4B00", soft: "#FFF1D6" },
        approved: { DEFAULT: "#1D4A9E", soft: "#E6EEFB" },
        paid:     { DEFAULT: "#17663A", soft: "#E3F4EA" },
        danger:   { DEFAULT: "#A3241A", soft: "#FDECEA", line: "#F3C1BB" },
        whatsapp: { DEFAULT: "#1F8A4C", dark: "#17703D" },
      },
      fontFamily: {
        sans:    ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-playfair)", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;

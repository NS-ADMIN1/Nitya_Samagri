// apps/panditji_DashBoard/lib/theme.ts
//
// Brand values the portal needs in JS. Styling itself uses the Tailwind
// classes generated from tailwind.config.ts — keep the two in step, and in
// step with apps/admin/lib/theme.ts and apps/web/lib/theme.js.

export const BRAND = {
  name: "Nitya Samagri",
  panel: "Pandit Partner Portal",
  logoMark: "/brand/logo-mark.png", // NS monogram
  logoFull: "/brand/logo-full.png", // monogram + name + since 2026
  storefrontUrl: process.env.NEXT_PUBLIC_STORE_URL || "https://nityasamagri.in",
} as const;

/** Help & Support — same contact details as the storefront (apps/web/lib/theme.js). */
export const SUPPORT = {
  email: "support@nityasamagri.in",
  phone: "+91 8595427053",
  phoneHref: "tel:+918595427053",
  hours: "Mon–Sat, 10am–7pm",
} as const;

export const COLORS = {
  navy: "#071C42",
  navySoft: "#12306A",
  gold: "#D6AF43",
  goldInk: "#7D5F0C",
  saffron: "#F28C28",
  saffronInk: "#B4530A",
  white: "#FFFFFF",
  offwhite: "#F8F8F5",
  mist: "#F1F2F4",
  line: "#E4E5E8",
  slate: "#4A5470",
  whatsapp: "#1F8A4C",
} as const;

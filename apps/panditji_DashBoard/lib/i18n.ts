// apps/panditji_DashBoard/lib/i18n.ts
//
// English and Hindi wording for the sign-in screen, so Pandits can sign in in
// the language they are most comfortable with. The choice is remembered on
// this device. The rest of the portal is in English for now.

export type Lang = "en" | "hi";

const LANG_KEY = "nitya_pandit_lang";

export function getSavedLang(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    return window.localStorage.getItem(LANG_KEY) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}

export function saveLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // private mode: the choice just isn't remembered
  }
}

const en = {
  portal: "Pandit Partner Portal",
  signIn: "Sign in",
  intro: "Use the mobile number or email registered with Nitya Samagri. No password needed.",
  mobile: "Mobile",
  email: "Email",
  mobileNumber: "Mobile number",
  emailAddress: "Email address",
  sendOtp: "Send OTP",
  sendCode: "Send code",
  sending: "Sending…",
  enterOtp: "Enter OTP",
  otpLabel: "6-digit OTP",
  sentTo: "We sent a 6-digit code to ",
  verify: "Verify & continue",
  verifying: "Checking…",
  changeNumber: "Change number",
  changeEmail: "Change email",
  resend: "Resend OTP",
  resendIn: "Resend OTP in ",
  resent: "A new OTP has been sent",
  apply: "New Pandit? Apply to become a partner",
  safety: "Nitya Samagri never asks for your OTP on calls or WhatsApp.",
  errPhone: "Enter a valid 10-digit mobile number.",
  errEmail: "Enter a valid email address.",
  errOtp: "Enter the 6-digit code.",
  errSetup: "Mobile sign-in is not set up yet. Please use your email.",
  checking: "Checking your sign-in…",
};

export type LoginText = typeof en;

const hi: LoginText = {
  portal: "पंडित पार्टनर पोर्टल",
  signIn: "साइन इन करें",
  intro: "नित्य सामग्री में पंजीकृत मोबाइल नंबर या ईमेल डालें। पासवर्ड की ज़रूरत नहीं है।",
  mobile: "मोबाइल",
  email: "ईमेल",
  mobileNumber: "मोबाइल नंबर",
  emailAddress: "ईमेल पता",
  sendOtp: "OTP भेजें",
  sendCode: "कोड भेजें",
  sending: "भेजा जा रहा है…",
  enterOtp: "OTP दर्ज करें",
  otpLabel: "6 अंकों का OTP",
  sentTo: "6 अंकों का कोड भेजा गया है: ",
  verify: "सत्यापित करें और आगे बढ़ें",
  verifying: "जाँच हो रही है…",
  changeNumber: "नंबर बदलें",
  changeEmail: "ईमेल बदलें",
  resend: "OTP दोबारा भेजें",
  resendIn: "OTP दोबारा भेजें ",
  resent: "नया OTP भेज दिया गया है",
  apply: "नए पंडित जी? पार्टनर बनने के लिए आवेदन करें",
  safety: "नित्य सामग्री कभी भी कॉल या WhatsApp पर आपका OTP नहीं माँगती।",
  errPhone: "कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।",
  errEmail: "कृपया सही ईमेल पता दर्ज करें।",
  errOtp: "कृपया 6 अंकों का कोड दर्ज करें।",
  errSetup: "मोबाइल से साइन इन अभी उपलब्ध नहीं है। कृपया ईमेल का उपयोग करें।",
  checking: "आपका साइन इन जाँचा जा रहा है…",
};

export const LOGIN_TEXT: Record<Lang, LoginText> = { en, hi };

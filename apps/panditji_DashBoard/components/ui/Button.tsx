// apps/panditji_DashBoard/components/ui/Button.tsx
//
// The one button for the portal. Pass `href` to get a link that looks the
// same (internal pages use Next's Link; email, phone and web addresses use a
// plain <a>). Default height is 44px so it is easy to tap on a phone; use
// size="sm" only inside dense table rows.

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

export type ButtonVariant =
  | "gold"      // main action on a page (Save, Send OTP, Share my QR)
  | "primary"   // navy, the second-strongest action
  | "ghost"     // white with a border
  | "quiet"     // text only
  | "saffron"   // money out: Withdraw
  | "whatsapp"  // Share on WhatsApp
  | "onDark"    // outline button on a navy background
  | "danger";

const VARIANT: Record<ButtonVariant, string> = {
  gold: "border-gold bg-gold text-navy hover:bg-gold-dark",
  primary: "border-navy bg-navy text-white hover:bg-navy-hover",
  ghost: "border-field bg-white text-navy hover:border-navy",
  quiet: "border-transparent bg-transparent text-navy hover:bg-mist",
  saffron: "border-saffron bg-saffron text-navy hover:bg-saffron-dark",
  whatsapp: "border-whatsapp bg-whatsapp text-white hover:bg-whatsapp-dark",
  onDark: "border-white/50 bg-transparent text-white hover:border-gold",
  danger: "border-danger-line bg-white text-danger hover:bg-danger-soft",
};

const SIZE = {
  lg: "h-[50px] px-5 text-[15px]",
  md: "h-11 px-[18px] text-sm",
  sm: "h-9 px-3 text-[13px]",
};

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: ButtonVariant;
  size?: keyof typeof SIZE;
  icon?: IconName;
  /** Icon after the text instead of before it. */
  iconRight?: IconName;
  fullWidth?: boolean;
  /** Blocks clicks while a request is running and shows `loadingText`. */
  loading?: boolean;
  loadingText?: string;
  /** Renders a link instead of a button. */
  href?: string;
  /** For links: open in a new tab (web addresses such as WhatsApp). */
  newTab?: boolean;
  className?: string;
  children: ReactNode;
}

function isExternal(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href);
}

export default function Button({
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  fullWidth = false,
  loading = false,
  loadingText = "Please wait…",
  href,
  newTab = false,
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = [
    "inline-flex min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border font-sans font-semibold transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50",
    VARIANT[variant],
    SIZE[size],
    fullWidth ? "w-full" : "",
    className,
  ].join(" ");

  const iconSize = size === "sm" ? 16 : 18;
  const content = (
    <>
      {icon && <Icon name={icon} size={iconSize} />}
      {loading ? loadingText : children}
      {iconRight && !loading && <Icon name={iconRight} size={iconSize} />}
    </>
  );

  if (href && !disabled && !loading) {
    if (isExternal(href)) {
      return (
        <a href={href} className={classes} {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {content}
        </a>
      );
    }
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }

  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={classes} {...rest}>
      {content}
    </button>
  );
}

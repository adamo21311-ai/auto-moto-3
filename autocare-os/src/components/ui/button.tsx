import Link from "next/link";
import { forwardRef } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "navy";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-[12px] font-semibold transition-all duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 whitespace-nowrap select-none";
const variants: Record<Variant, string> = {
  primary: "bg-brand text-white shadow-[0_6px_18px_-6px_rgb(31_92_255/0.6)] hover:shadow-[0_10px_24px_-8px_rgb(91_76_240/0.65)] hover:brightness-110",
  navy: "bg-[#0a1a3f] text-white hover:bg-[#12285a]",
  secondary: "bg-surface text-ink border border-line-strong hover:border-electric-600/40 hover:bg-electric-50/60",
  ghost: "text-ink-soft hover:bg-navy-100/60 hover:text-ink",
  danger: "bg-danger-600 text-white hover:bg-danger-700",
};
const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-[13px]",
  md: "h-11 px-4 text-[14px]",
  lg: "h-12 px-6 text-[15px]",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", className, type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...props} />;
});

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...props}>
      {children}
    </Link>
  );
}

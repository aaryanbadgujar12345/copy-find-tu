import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { copy } from "@/lib/copy";

export function PanelHeader({
  title,
  back,
  children,
}: {
  title: string;
  back?: string;
  children?: ReactNode;
}) {
  return (
    <header
      data-drag
      className="sticky top-0 z-10 flex touch-none items-start gap-2 bg-linear-to-b from-paper from-85% to-paper/0 px-5 pt-1 pb-4 lg:pt-6"
    >
      {back ? (
        <Link
          href={back}
          aria-label={copy.common.back}
          className="-ml-1.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-mist text-ink transition hover:bg-line active:bg-press"
        >
          <ChevronLeft aria-hidden size={22} />
        </Link>
      ) : null}
      <h1 className="min-w-0 flex-1 pt-1 text-[24px] leading-8 font-bold tracking-[-0.02em] text-balance">
        {title}
      </h1>
      {children}
    </header>
  );
}

export function Section({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`px-5 py-3 ${className}`}>
      {title ? (
        <h2 className="mb-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  );
}

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition select-none active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

export const buttonStyles = {
  primary: `${buttonBase} h-12 px-6 text-[15px] bg-brand text-navy shadow-[0_1px_2px_rgb(0_117_154/0.25)] hover:bg-[#13b4e2] active:bg-[#0096c2]`,
  secondary: `${buttonBase} h-12 px-6 text-[15px] bg-mist text-ink hover:bg-line active:bg-press`,
  quiet: `${buttonBase} h-11 px-4 text-[15px] text-brand-deep hover:bg-brand-soft active:bg-[#cfeef8]`,
  danger: `${buttonBase} h-12 px-6 text-[15px] bg-full text-white hover:bg-[#b84a4a]`,
};

export function RowLink({
  href,
  title,
  subtitle,
  leading,
  trailing,
}: {
  href: string;
  title: string;
  subtitle?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-press="row"
      className="group -mx-2.5 flex min-h-14 items-center gap-3 rounded-2xl px-2.5 py-2.5 transition hover:bg-mist active:bg-press"
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium">{title}</span>
        {subtitle ? (
          <span className="mt-0.5 block text-[13px] text-ink-2">
            {subtitle}
          </span>
        ) : null}
      </span>
      {trailing}
      <ChevronRight
        aria-hidden
        size={18}
        className="shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  );
}

export function IconTile({
  children,
  tone = "mist",
}: {
  children: ReactNode;
  tone?: "mist" | "brand";
}) {
  return (
    <span
      aria-hidden
      className={`flex size-10 shrink-0 items-center justify-center rounded-[12px] ${
        tone === "brand"
          ? "bg-brand-soft text-brand-deep"
          : "bg-mist text-ink-2"
      }`}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  body,
  icon,
  children,
}: {
  title: string;
  body?: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {icon ? (
        <span
          aria-hidden
          className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-mist text-ink-2"
        >
          {icon}
        </span>
      ) : null}
      <p className="text-[17px] font-semibold">{title}</p>
      {body ? (
        <p className="mt-1 max-w-72 text-[14px] text-ink-2">{body}</p>
      ) : null}
      {children ? <div className="mt-5">{children}</div> : null}
    </div>
  );
}

export function ChipLink({
  active,
  ...props
}: ComponentProps<typeof Link> & { active: boolean }) {
  return (
    <Link
      {...props}
      aria-current={active ? "true" : undefined}
      data-press
      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium whitespace-nowrap transition ${
        active
          ? "bg-navy text-white"
          : "bg-mist text-ink hover:bg-line active:bg-press"
      }`}
    />
  );
}

export function Skeleton({ className }: { className: string }) {
  return <span aria-hidden className={`block skeleton ${className}`} />;
}

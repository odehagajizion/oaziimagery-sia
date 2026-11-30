"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icons, type IconName } from "@/components/icons";
import { MarkTile } from "@/components/Mark";

export type NavItem = { href: string; label: string; icon: IconName; badge?: number; soon?: boolean };

type Props = {
  nav: NavItem[];
  person: { name: string; initials: string; roleLabel: string };
  signOut: () => Promise<void>;
  children: React.ReactNode;
};

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <MarkTile size={36} />
      <div className="leading-tight">
        <div className="text-[15px] font-bold text-white">OAZI IMAGERY SIA</div>
        <div className="text-xs text-soft">Service Intelligence Architecture</div>
      </div>
    </div>
  );
}

export function Shell({ nav, person, signOut, children }: Props) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  const sidebar = (
    <div className="flex h-full flex-col gap-6 bg-ink px-4 py-6">
      <div className="px-2">
        <Brand />
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {nav.map((item) => {
          const Icon = Icons[item.icon];
          const inner = (
            <>
              <Icon className="shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.soon ? (
                <span className="rounded-full border border-ink-3 px-2 py-0.5 text-[11px] text-soft">Soon</span>
              ) : item.badge ? (
                <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-blue px-1.5 text-xs font-semibold text-white">
                  {item.badge}
                </span>
              ) : null}
            </>
          );
          const cls = "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium";
          if (item.soon) {
            return (
              <span key={item.href} aria-disabled="true" title="Coming in a later phase" className={`${cls} text-soft/60`}>
                {inner}
              </span>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              aria-current={active(item.href) ? "page" : undefined}
              className={`${cls} ${active(item.href) ? "bg-ink-3 text-white" : "text-soft hover:bg-ink-2 hover:text-white"}`}
            >
              {inner}
            </Link>
          );
        })}
      </nav>
      <div className="flex items-center gap-3 border-t border-ink-3 px-2 pt-4">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blue text-xs font-bold text-white">
          {person.initials}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-semibold text-white">{person.name}</div>
          <div className="text-xs text-soft">{person.roleLabel}</div>
        </div>
        <form action={signOut}>
          <button className="rounded-lg px-2 py-1 text-xs text-soft underline hover:text-white">Sign out</button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-[248px] print:pl-0">
      <aside className="fixed inset-y-0 left-0 hidden w-[248px] lg:block print:hidden">{sidebar}</aside>

      {/* Phone and tablet: top bar with a slide-out menu. */}
      <div className="sticky top-0 z-30 flex items-center justify-between bg-ink px-4 py-3 lg:hidden print:hidden">
        <Brand />
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          className="rounded-lg p-2 text-white"
        >
          <Icons.menu />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw]">
            {sidebar}
            <button
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-6 rounded-lg p-2 text-white"
            >
              <Icons.close />
            </button>
          </div>
        </div>
      )}

      <main id="main" className="mx-auto max-w-[1240px] px-4 py-6 sm:px-8 sm:py-8">
        {children}
      </main>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Praxy in a pose that fits the moment. Decorative, so empty alt; 360px WebP, lazy.
export const Pose = ({ name, className = "" }) => (
  <img src={`/brand/poses/${name}.webp`} alt="" loading="lazy" decoding="async" draggable={false} className={`pointer-events-none select-none ${className}`} />
);

const LINKS = [["/", "Desk"], ["/connectors", "Connectors"], ["/in-your-ai", "In your AI"], ["/pricing", "Pricing"], ["/settings", "Settings"]];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 rounded-full bg-soft/80 p-1 text-sm">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={`shrink-0 rounded-full px-3 py-1 font-medium transition ${path === href ? "bg-paper text-petrol shadow-sm" : "text-muted hover:text-ink"}`}>{label}</Link>
      ))}
    </nav>
  );
}

// One header for every page: a single row on all widths. Tabs inline from 768px, a menu button below that.
export function Header({ extra }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open]);
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-4">
      <div className="mx-auto max-w-[1180px] rounded-[26px] border border-white/80 bg-[rgb(250_252_255/0.78)] shadow-float backdrop-blur-xl backdrop-saturate-150">
        <div className="flex h-14 items-center gap-4 pl-4 pr-2 sm:pl-5 sm:pr-3">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Praxy Seeker Desk home">
            <img src="/brand/praxy-wordmark-ink.svg" alt="Praxy" className="h-5 w-auto sm:h-6" />
            <span className="hidden rounded-full bg-tint px-2.5 py-0.5 text-xs font-medium text-petrol sm:inline">Seeker Desk</span>
          </Link>
          <div className={`hidden md:block ${extra ? "" : "md:ml-auto"}`}><Nav /></div>
          {extra && <div className="ml-auto hidden gap-5 text-sm lg:flex">{extra}</div>}
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? "Close menu" : "Open menu"}
            className="ml-auto grid h-10 w-10 place-items-center rounded-full text-ink transition hover:bg-soft active:scale-95 md:hidden">
            <span aria-hidden className="relative block h-3.5 w-5">
              <i className={`absolute left-0 top-0 h-0.5 w-5 rounded-full bg-current transition-transform duration-200 ${open ? "translate-y-[6px] rotate-45" : ""}`} />
              <i className={`absolute left-0 top-1.5 h-0.5 w-5 rounded-full bg-current transition-opacity duration-150 ${open ? "opacity-0" : ""}`} />
              <i className={`absolute left-0 top-3 h-0.5 w-5 rounded-full bg-current transition-transform duration-200 ${open ? "-translate-y-[6px] -rotate-45" : ""}`} />
            </span>
          </button>
        </div>
        {open && (
          <nav id="mobile-nav" className="rise border-t border-line/70 px-2 pb-2 pt-1.5 md:hidden">
            {LINKS.map(([href, label]) => (
              <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
                className={`flex items-center justify-between rounded-2xl px-3 py-3 text-[15px] font-medium transition ${path === href ? "bg-tint text-petrol" : "text-ink hover:bg-soft"}`}>
                {label}<span aria-hidden className="text-muted">→</span>
              </Link>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}

// Page frame for the secondary pages: same background and glass header as the Desk.
export function Shell({ title, lead, pose, children }) {
  return (
    <div className="relative min-h-screen">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] overflow-hidden bg-gradient-to-b from-hero to-canvas">
        <div className="blueprint absolute inset-0" />
        <div className="aurora absolute -left-24 top-10 h-80 w-80 rounded-full bg-sky/20 blur-3xl" />
      </div>
      <Header />
      <main className="relative mx-auto max-w-[1180px] px-4 pb-20">
        <section className="rise flex items-end justify-between gap-4 py-6 sm:py-10">
          <div className="min-w-0">
            <h1 className="text-[clamp(28px,4vw,44px)] font-semibold leading-tight tracking-tight">{title}</h1>
            <p className="mt-2 max-w-2xl text-muted">{lead}</p>
          </div>
          {pose && <Pose name={pose} className="bob -mb-2 h-24 w-auto shrink-0 drop-shadow-[0_14px_18px_rgb(11_42_111/0.16)] sm:h-36" />}
        </section>
        {children}
      </main>
    </div>
  );
}

export function Panel({ title, right, children, className = "" }) {
  return (
    <section className={`rise min-w-0 rounded-[var(--radius-card)] border border-line bg-paper p-5 shadow-float ${className}`}>
      {(title || right) && <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-xs font-medium uppercase tracking-wider text-muted">{title}</h2>{right}</div>}
      {children}
    </section>
  );
}

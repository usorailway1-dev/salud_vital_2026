"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import {
  IconCalendar,
  IconHeart,
  IconHome,
  IconPill,
} from "@/components/ui/icons";

/**
 * Navegación inferior fija de 4 pestañas (spec §7).
 * La pestaña activa lleva fondo `ice` en el ícono y texto en negritas.
 * Las pantallas de detalle de Mi salud mantienen activa "Mi salud".
 */

const TABS = [
  { href: "/app", label: "Inicio", Icon: IconHome, match: (p: string) => p === "/app" },
  {
    href: "/app/citas",
    label: "Mis citas",
    Icon: IconCalendar,
    match: (p: string) => p.startsWith("/app/citas") || p.startsWith("/app/agendar"),
  },
  {
    href: "/app/salud",
    label: "Mi salud",
    Icon: IconHeart,
    match: (p: string) => p.startsWith("/app/salud") || p.startsWith("/app/chat"),
  },
  {
    href: "/app/farmacia",
    label: "Farmacia/Lab",
    Icon: IconPill,
    match: (p: string) =>
      p.startsWith("/app/farmacia") || p.startsWith("/app/laboratorio"),
  },
];

export function BottomNav({ unreadCount }: { unreadCount?: number }) {
  const pathname = usePathname();

  return (
    <nav
      className="fixed bottom-0 left-1/2 z-30 h-[84px] w-full max-w-[480px] -translate-x-1/2 border-t border-line bg-white/95 backdrop-blur"
      aria-label="Navegación principal"
    >
      <ul className="grid h-full grid-cols-4 pb-[max(8px,env(safe-area-inset-bottom))]">
        {TABS.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href} className="flex">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className="sv-press flex flex-1 flex-col items-center justify-center gap-1 pt-2"
              >
                <span
                  className={cn(
                    "flex h-8 w-14 items-center justify-center rounded-full transition-colors",
                    active ? "bg-ice text-blue" : "text-muted",
                  )}
                >
                  <Icon size={21} />
                </span>
                <span
                  className={cn(
                    "text-[10.5px] leading-none",
                    active ? "font-bold text-navy" : "font-medium text-muted",
                  )}
                >
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {unreadCount !== undefined && unreadCount > 0 && (
        <span className="sr-only" role="status">
          Tienes {unreadCount} notificaciones sin leer.
        </span>
      )}
    </nav>
  );
}

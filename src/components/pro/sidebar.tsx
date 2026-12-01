"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/primitives";
import {
  IconArrowRightLeft,
  IconCalendar,
  IconChat,
  IconLogout,
  IconUsers,
  IconX,
} from "@/components/ui/icons";
import { logoutAction } from "@/server/actions/auth";
import type { RecentPatient } from "@/server/queries/pro";

/**
 * Sidebar navy del Portal profesional (spec §8).
 * ~240 px en escritorio; en pantallas angostas se convierte en una barra
 * superior con menú desplegable.
 */

type NavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number;
  exact?: boolean;
};

export function ProSidebar({
  user,
  pendingReferrals,
  unreadMessages,
  recentPatients,
}: {
  user: {
    name: string;
    initials: string;
    avatarColor: string;
    title: string;
    specialtyLabel: string;
    subspecialty: string | null;
  };
  pendingReferrals: number;
  unreadMessages: number;
  recentPatients: RecentPatient[];
}) {
  const pathname = usePathname();
  // Guardamos la ruta junto al estado del menú: al navegar, `open` se deriva
  // en false sin necesidad de un efecto.
  const [menu, setMenu] = useState({ path: pathname, open: false });
  const open = menu.path === pathname && menu.open;
  const setOpen = (value: boolean) => setMenu({ path: pathname, open: value });

  const items: NavItem[] = [
    { href: "/pro", label: "Agenda", icon: <IconCalendar size={19} />, exact: true },
    { href: "/pro/pacientes", label: "Expedientes", icon: <IconUsers size={19} /> },
    {
      href: "/pro/interconsultas",
      label: "Interconsultas",
      icon: <IconArrowRightLeft size={19} />,
      badge: pendingReferrals,
    },
    {
      href: "/pro/mensajes",
      label: "Mensajes",
      icon: <IconChat size={19} />,
      badge: unreadMessages,
    },
  ];

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href);

  return (
    <>
      {/* Barra superior en pantallas angostas */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-navy/20 bg-navy px-4 py-2.5 text-white lg:hidden">
        <Link href="/pro" className="flex min-w-0 items-center gap-2.5">
          <Image
            src="/brand/isotipo.svg"
            alt=""
            width={30}
            height={30}
            className="shrink-0"
          />
          <span className="truncate font-display text-[14px] font-bold leading-tight">
            Salud Vital{" "}
            <span className="font-normal text-sky">· Portal profesional</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="pro-nav"
          aria-label={open ? "Cerrar menú" : "Abrir menú"}
          className="sv-tap sv-press ml-auto flex items-center justify-center rounded-[12px] text-white"
        >
          {open ? (
            <IconX size={22} />
          ) : (
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          )}
        </button>
        {(pendingReferrals > 0 || unreadMessages > 0) && !open && (
          <span className="sv-badge bg-sky text-navy" aria-hidden="true">
            {pendingReferrals + unreadMessages}
          </span>
        )}
      </header>

      <nav
        id="pro-nav"
        aria-label="Navegación del portal profesional"
        className={cn(
          "z-20 flex w-full shrink-0 flex-col gap-1 bg-navy px-3 pb-4 text-white lg:sticky lg:top-0 lg:h-dvh lg:w-[240px] lg:overflow-y-auto lg:pt-5",
          open ? "flex" : "hidden lg:flex",
        )}
      >
        <Link
          href="/pro"
          className="mb-5 hidden items-center gap-2.5 px-2 lg:flex"
        >
          <Image src="/brand/isotipo.svg" alt="" width={34} height={34} />
          <span className="font-display text-[14px] font-bold leading-tight">
            Salud Vital
            <span className="block text-[11.5px] font-semibold text-sky">
              Portal profesional
            </span>
          </span>
        </Link>

        <ul className="space-y-1 pt-3 lg:pt-0">
          {items.map((item) => {
            const active = isActive(item);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "sv-press flex min-h-11 items-center gap-3 rounded-[12px] px-3 text-[13.5px] font-semibold transition-colors",
                    active
                      ? "bg-white/14 text-white"
                      : "text-sky hover:bg-white/8 hover:text-white",
                  )}
                >
                  <span className="shrink-0" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className="sv-badge bg-sky text-navy"
                      aria-label={`${item.badge} pendientes`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>

        {recentPatients.length > 0 && (
          <div className="mt-6">
            <p className="sv-label px-3 pb-2 text-sky/80">Pacientes recientes</p>
            <ul className="space-y-0.5">
              {recentPatients.map((patient) => (
                <li key={patient.id}>
                  <Link
                    href={`/pro/pacientes/${patient.id}`}
                    className={cn(
                      "sv-press flex min-h-11 items-center gap-2.5 rounded-[12px] px-3 text-[13px] transition-colors",
                      pathname === `/pro/pacientes/${patient.id}`
                        ? "bg-white/14 text-white"
                        : "text-sky hover:bg-white/8 hover:text-white",
                    )}
                  >
                    <Avatar
                      initials={patient.initials}
                      color={patient.avatarColor}
                      size={26}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        {patient.name}
                      </span>
                      <span className="block text-[11px] text-sky/75">
                        {patient.folio}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 rounded-[16px] bg-white/10 p-3 lg:mt-auto">
          <div className="flex items-center gap-2.5">
            <Avatar
              initials={user.initials}
              color={user.avatarColor}
              size={38}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">
                {user.title} {user.name}
              </p>
              <p className="truncate text-[11.5px] text-sky">
                {user.subspecialty ?? user.specialtyLabel}
              </p>
            </div>
          </div>
          <form action={logoutAction} className="mt-2.5">
            <button
              type="submit"
              className="sv-press flex min-h-11 w-full items-center justify-center gap-2 rounded-[12px] border border-white/25 text-[13px] font-semibold text-white"
            >
              <IconLogout size={17} />
              Cerrar sesión
            </button>
          </form>
        </div>
      </nav>
    </>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/primitives";
import {
  IconBanknote,
  IconChart,
  IconFlask,
  IconGrid,
  IconLogout,
  IconMegaphone,
  IconMenu,
  IconPill,
  IconScan,
  IconSettings,
  IconX,
} from "@/components/ui/icons";
import { logoutAction } from "@/server/actions/auth";
import { selectBranch } from "@/server/actions/admin";

/**
 * Sidebar blanco del panel administrativo (spec §9).
 * ~240 px en escritorio; en pantallas angostas se convierte en una barra
 * superior con menú desplegable.
 */

export type AdminNavItem = {
  area: string;
  label: string;
  href: string;
};

const AREA_ICON: Record<string, ReactNode> = {
  operacion: <IconChart size={19} />,
  finanzas: <IconBanknote size={19} />,
  consultorios: <IconGrid size={19} />,
  marketing: <IconMegaphone size={19} />,
  recepcion: <IconScan size={19} />,
  farmacia: <IconPill size={19} />,
  laboratorio: <IconFlask size={19} />,
  configuracion: <IconSettings size={19} />,
};

export function AdminSidebar({
  items,
  user,
  branches,
  activeBranchId,
}: {
  items: AdminNavItem[];
  user: {
    name: string;
    initials: string;
    avatarColor: string;
    roleLabel: string;
  };
  branches: { id: string; name: string; address: string }[];
  activeBranchId: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? null;
  const currentLabel =
    items.find((item) => pathname.startsWith(item.href))?.label ?? "Panel";

  const onBranchChange = (branchId: string) => {
    startTransition(async () => {
      await selectBranch(branchId);
      router.refresh();
    });
  };

  return (
    <>
      {/* Barra superior en pantallas angostas */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-white px-4 py-2.5 lg:hidden">
        <Image
          src="/brand/logo.svg"
          alt="Salud Vital · Unidad de atención médica"
          width={150}
          height={34}
          priority
          className="h-[34px] w-auto"
        />
        <span className="ml-1 min-w-0 truncate text-[12.5px] font-semibold text-muted">
          {currentLabel}
        </span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="admin-nav"
          aria-label={open ? "Cerrar menú" : "Abrir menú"}
          className="sv-tap sv-press ml-auto flex items-center justify-center rounded-[12px] text-navy"
        >
          {open ? <IconX size={22} /> : <IconMenu size={22} />}
        </button>
      </header>

      <nav
        id="admin-nav"
        aria-label="Navegación del panel administrativo"
        className={cn(
          "z-20 w-full shrink-0 flex-col gap-1 border-line bg-white px-3 pb-4 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[240px] lg:overflow-y-auto lg:border-r lg:pt-5",
          open ? "flex border-b" : "hidden",
        )}
      >
        <Link href="/admin" className="mb-5 hidden px-2 lg:block">
          <Image
            src="/brand/logo.svg"
            alt="Salud Vital · Unidad de atención médica"
            width={200}
            height={46}
            priority
            className="h-[46px] w-auto"
          />
          <span className="sr-only">Panel administrativo</span>
        </Link>

        <p className="sv-label hidden px-3 pb-1.5 text-muted lg:block">
          Panel administrativo
        </p>

        <ul className="space-y-1 pt-3 lg:pt-0">
          {items.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "sv-press flex min-h-11 items-center gap-3 rounded-[12px] px-3 text-[13.5px] font-semibold transition-colors",
                    active
                      ? "bg-ice text-navy"
                      : "text-ink-2 hover:bg-bg hover:text-navy",
                  )}
                >
                  <span
                    className={cn("shrink-0", active ? "text-blue" : "text-muted")}
                    aria-hidden="true"
                  >
                    {AREA_ICON[item.area]}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 rounded-[16px] border border-line bg-bg p-3 lg:mt-auto">
          <div className="flex items-center gap-2.5">
            <Avatar
              initials={user.initials}
              color={user.avatarColor}
              size={38}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold text-navy">
                {user.name}
              </p>
              <p className="truncate text-[11.5px] text-muted">
                {user.roleLabel}
              </p>
            </div>
          </div>

          {branches.length > 1 ? (
            <div className="mt-2.5">
              <label
                htmlFor="admin-branch"
                className="sv-label block pb-1 text-muted"
              >
                Sucursal
              </label>
              <select
                id="admin-branch"
                className="sv-input min-h-11 py-2 text-[13px]"
                value={activeBranchId ?? ""}
                disabled={pending}
                onChange={(event) => onBranchChange(event.target.value)}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            activeBranch && (
              <p className="mt-2 text-[11.5px] text-muted">
                {activeBranch.name}
              </p>
            )
          )}

          <form action={logoutAction} className="mt-2.5">
            <button
              type="submit"
              className="sv-btn sv-btn-secondary min-h-11 w-full text-[13px]"
            >
              <IconLogout size={17} />
              Cerrar sesión
            </button>
          </form>
        </div>

        <p className="mt-3 px-2 text-[11px] leading-relaxed text-muted">
          Consideraciones normativas a validar con asesoría legal
        </p>
      </nav>
    </>
  );
}

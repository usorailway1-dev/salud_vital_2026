"use client";

import type { ComponentType } from "react";

import { cn } from "@/lib/cn";
import type { TherapyResourceType } from "@/lib/enums";
import { Card, EmptyState } from "@/components/ui/primitives";
import { FilterChips } from "@/components/ui/controls";
import {
  IconClipboard,
  IconFile,
  IconSparkle,
  IconStar,
  IconWind,
} from "@/components/ui/icons";
import type { TherapyResourceDTO } from "@/server/queries/psicologia";

/**
 * "Buzón de tu terapeuta" (spec §7.7): contador de pendientes, filtros por
 * tipo y la lista con el punto naranja de lo que todavía no se abre.
 */

export type InboxFilter = "todos" | "REFLECTION" | "EXERCISE" | "ACTIVITY";

const FILTERS: { value: InboxFilter; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "REFLECTION", label: "Reflexiones" },
  { value: "EXERCISE", label: "Ejercicios" },
  { value: "ACTIVITY", label: "Actividades" },
];

const ICONS: Record<
  TherapyResourceType,
  ComponentType<{ size?: number; className?: string }>
> = {
  REFLECTION: IconSparkle,
  EXERCISE: IconWind,
  ACTIVITY: IconClipboard,
  PDF: IconFile,
};

export function Inbox({
  resources,
  unreadCount,
  filter,
  onFilterChange,
  onOpen,
}: {
  resources: TherapyResourceDTO[];
  unreadCount: number;
  filter: InboxFilter;
  onFilterChange: (filter: InboxFilter) => void;
  onOpen: (resource: TherapyResourceDTO) => void;
}) {
  const visible =
    filter === "todos"
      ? resources
      : resources.filter((item) => item.type === filter);

  return (
    <Card as="section" className="p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[16px] font-bold text-navy">
          Buzón de tu terapeuta
        </h2>
        <p
          className={cn(
            "text-[12px] font-bold",
            unreadCount > 0 ? "text-orange" : "text-muted",
          )}
        >
          {unreadCount > 0
            ? `${unreadCount} sin leer`
            : "Todo al día"}
        </p>
      </div>

      <FilterChips
        className="mt-3"
        ariaLabel="Filtrar el buzón por tipo"
        options={FILTERS.map((item) => ({
          ...item,
          count:
            item.value === "todos"
              ? resources.length
              : resources.filter((r) => r.type === item.value).length,
        }))}
        value={filter}
        onChange={onFilterChange}
      />

      {visible.length === 0 ? (
        <EmptyState
          icon={<IconSparkle size={22} />}
          title="Nada por aquí todavía"
          description="Cuando tu psicóloga te envíe algo, lo verás en este buzón."
        />
      ) : (
        <ul role="list" className="mt-3 divide-y divide-line">
          {visible.map((resource) => {
            const Icon = ICONS[resource.type];
            return (
              <li key={resource.id}>
                <button
                  type="button"
                  onClick={() => onOpen(resource)}
                  className="sv-press flex w-full items-center gap-3 py-3 text-left"
                >
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-orange-bg text-orange"
                    aria-hidden="true"
                  >
                    <Icon size={19} />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="sv-label flex items-center gap-1.5 text-muted">
                      {resource.typeLabel}
                      {resource.favorite && (
                        <>
                          <IconStar size={12} className="text-orange" />
                          <span className="sr-only">En favoritos</span>
                        </>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[14px] font-bold text-navy">
                      {resource.title}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 block text-[12px]",
                        resource.completed ? "text-green" : "text-muted",
                      )}
                    >
                      {resource.meta}
                    </span>
                  </span>

                  {!resource.read && (
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full bg-orange"
                      aria-label="Sin leer"
                      role="img"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

import Link from "next/link";
import type { ComponentType } from "react";

import { sinceLabel } from "@/lib/format";
import { Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import {
  IconApple,
  IconArrowRightLeft,
  IconBell,
  IconBrain,
  IconCalendar,
  IconChat,
  IconDumbbell,
  IconFile,
  IconFlask,
  IconPill,
  IconWallet,
} from "@/components/ui/icons";
import { getRecentUpdates, type UpdateItem } from "@/server/queries/home";

/**
 * "Actualizaciones" de Inicio (spec §7.1): los últimos eventos del paciente
 * con el ícono y el color del área a la que pertenecen.
 */

type Visual = { Icon: ComponentType<{ size?: number }>; className: string };

const DEFAULT_VISUAL: Visual = {
  Icon: IconBell,
  className: "bg-bg-2 text-muted",
};

/** Ícono y tinte por tipo de notificación (spec §3.1: color por especialidad). */
const VISUALS: Record<string, Visual> = {
  LAB_READY: { Icon: IconFlask, className: "bg-green-bg text-green" },
  THERAPY_RESOURCE: { Icon: IconBrain, className: "bg-orange-bg text-orange" },
  MOOD_REMINDER: { Icon: IconBrain, className: "bg-orange-bg text-orange" },
  EXERCISE_PROGRAM: { Icon: IconDumbbell, className: "bg-ice text-blue" },
  ROUTINE_UPDATED: { Icon: IconDumbbell, className: "bg-ice text-blue" },
  NUTRITION_PLAN: { Icon: IconApple, className: "bg-green-bg text-green" },
  MEAL_REVIEWED: { Icon: IconApple, className: "bg-green-bg text-green" },
  PRESCRIPTION: { Icon: IconFile, className: "bg-ice text-blue" },
  INSTRUCTIONS: { Icon: IconFile, className: "bg-ice text-blue" },
  REFERRAL_PENDING: {
    Icon: IconArrowRightLeft,
    className: "bg-ice text-blue",
  },
  REFERRAL_AUTHORIZED: {
    Icon: IconArrowRightLeft,
    className: "bg-ice text-blue",
  },
  APPOINTMENT_BOOKED: { Icon: IconCalendar, className: "bg-ice text-blue" },
  APPOINTMENT_REMINDER: {
    Icon: IconCalendar,
    className: "bg-orange-bg text-orange",
  },
  APPOINTMENT_CANCELLED: { Icon: IconCalendar, className: "bg-red-bg text-red" },
  APPOINTMENT_RESCHEDULED: { Icon: IconCalendar, className: "bg-ice text-blue" },
  PAYMENT_RECEIVED: { Icon: IconWallet, className: "bg-green-bg text-green" },
  ORDER_STATUS: { Icon: IconPill, className: "bg-green-bg text-green" },
  SPECIAL_REQUEST_QUOTED: { Icon: IconPill, className: "bg-ice text-blue" },
  CHAT_MESSAGE: { Icon: IconChat, className: "bg-ice text-blue" },
};

export function visualFor(type: string): Visual {
  return VISUALS[type] ?? DEFAULT_VISUAL;
}

export function UpdateRow({ item }: { item: UpdateItem }) {
  const { Icon, className } = visualFor(item.type);

  return (
    <div className="flex items-start gap-3">
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${className}`}
        aria-hidden="true"
      >
        <Icon size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold leading-snug text-navy">
          {item.title}
        </p>
        <p className="truncate text-[12.5px] text-muted">{item.body}</p>
      </div>
      <span className="shrink-0 pt-0.5 text-[11px] text-muted">
        {sinceLabel(new Date(item.createdAt))}
      </span>
    </div>
  );
}

export async function Updates({ userId }: { userId: string }) {
  const items = await getRecentUpdates(userId);

  return (
    <section className="px-5">
      <CardTitle
        action={
          <Link
            href="/app/notificaciones"
            className="text-[12.5px] font-semibold text-blue"
          >
            Ver todas
          </Link>
        }
      >
        Actualizaciones
      </CardTitle>

      {items.length === 0 ? (
        <Card className="mt-2.5">
          <EmptyState
            icon={<IconBell size={22} />}
            title="Sin novedades por ahora"
            description="Aquí verás tus resultados, rutinas y mensajes de tu equipo de salud."
          />
        </Card>
      ) : (
        <ul className="mt-2.5 space-y-2.5">
          {items.map((item) => (
            <li key={item.id}>
              {item.link ? (
                <Link href={item.link} className="sv-card sv-press block p-3.5">
                  <UpdateRow item={item} />
                </Link>
              ) : (
                <Card className="p-3.5">
                  <UpdateRow item={item} />
                </Card>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

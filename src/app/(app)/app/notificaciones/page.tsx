import Link from "next/link";
import { redirect } from "next/navigation";

import { requirePatient } from "@/lib/auth";
import { Card, EmptyState } from "@/components/ui/primitives";
import { IconBell, IconChevronLeft } from "@/components/ui/icons";
import { getAllNotifications } from "@/server/queries/home";
import {
  markAllRead,
  markNotificationRead,
} from "@/server/actions/notifications";
import { UpdateRow } from "@/components/app/home/updates";

export const dynamic = "force-dynamic";

/**
 * Centro de notificaciones (spec §7.12).
 * Lista simple con enlaces: abrir una la marca como leída en el servidor.
 */
export default async function NotificationsPage() {
  const { user } = await requirePatient();
  const items = await getAllNotifications(user.id);
  const unread = items.filter((n) => n.unread).length;

  async function openNotification(formData: FormData) {
    "use server";
    const id = String(formData.get("id") ?? "");
    const link = String(formData.get("link") ?? "") || "/app/notificaciones";
    await markNotificationRead(id);
    redirect(link);
  }

  async function markEverythingRead() {
    "use server";
    await markAllRead();
    redirect("/app/notificaciones");
  }

  return (
    <div className="space-y-4 pb-6 pt-4">
      <header className="flex items-center gap-2 px-5">
        <Link
          href="/app"
          aria-label="Volver a Inicio"
          className="sv-tap sv-press -ml-2 flex items-center justify-center rounded-full text-navy"
        >
          <IconChevronLeft size={22} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[21px] font-bold leading-tight text-navy">
            Notificaciones
          </h1>
          <p className="text-[12.5px] text-muted">
            {unread > 0
              ? `${unread} sin leer`
              : "Estás al día con tus avisos"}
          </p>
        </div>
      </header>

      {unread > 0 && (
        <div className="px-5">
          <form action={markEverythingRead}>
            <button type="submit" className="sv-btn sv-btn-secondary w-full">
              Marcar todas como leídas
            </button>
          </form>
        </div>
      )}

      {items.length === 0 ? (
        <div className="px-5">
          <Card>
            <EmptyState
              icon={<IconBell size={22} />}
              title="No tienes notificaciones"
              description="Te avisaremos cuando tengas resultados, recordatorios o mensajes de tu equipo de salud."
            />
          </Card>
        </div>
      ) : (
        <ul className="space-y-2.5 px-5">
          {items.map((item) => (
            <li key={item.id}>
              <form action={openNotification}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="link" value={item.link ?? ""} />
                <button
                  type="submit"
                  className={`sv-card sv-press relative block w-full p-3.5 text-left ${
                    item.unread ? "border-line-2" : ""
                  }`}
                >
                  <UpdateRow item={item} />
                  {item.unread && (
                    <span
                      className="absolute right-2 top-2 h-2 w-2 rounded-full bg-orange"
                      aria-label="Sin leer"
                      role="img"
                    />
                  )}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

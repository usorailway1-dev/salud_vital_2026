import Link from "next/link";

import { requirePatient } from "@/lib/auth";
import { IconChat } from "@/components/ui/icons";
import { AreaHeader } from "@/components/app/salud/area-header";
import { NutricionView } from "@/components/app/nutricion/nutricion-view";
import { getNutricionArea } from "@/server/queries/nutricion";

export const dynamic = "force-dynamic";

/** Nutrición (spec §7.6): Plan, Mi diario y Avances. */
export default async function NutricionPage() {
  const { patientId } = await requirePatient();
  const data = await getNutricionArea(patientId);

  return (
    <div className="pb-2">
      <AreaHeader
        title="Nutrición"
        subtitle={data.headerSubtitle}
        action={
          data.threadId ? (
            <ChatLink
              threadId={data.threadId}
              unread={data.unreadMessages}
              nutritionistName={data.nutritionistName}
            />
          ) : null
        }
      />
      <NutricionView data={data} />
    </div>
  );
}

/** Acceso al chat con la nutrióloga, con punto rojo si hay sin leer (§7.6). */
function ChatLink({
  threadId,
  unread,
  nutritionistName,
}: {
  threadId: string;
  unread: number;
  nutritionistName: string | null;
}) {
  const who = nutritionistName ?? "tu nutrióloga";
  const unreadLabel =
    unread === 1 ? "1 mensaje sin leer" : `${unread} mensajes sin leer`;

  return (
    <Link
      href={`/app/chat/${threadId}`}
      aria-label={
        unread > 0 ? `Chat con ${who}, ${unreadLabel}` : `Chat con ${who}`
      }
      className="sv-tap sv-press relative -mr-2.5 flex items-center justify-center rounded-full text-navy"
    >
      <IconChat size={22} />
      {unread > 0 && (
        <span
          className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red"
          aria-hidden="true"
        />
      )}
    </Link>
  );
}

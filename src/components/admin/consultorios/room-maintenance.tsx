"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconWrench } from "@/components/ui/icons";
import { setRoomStatus } from "@/server/actions/admin";

/** Cambio manual a limpieza/mantenimiento (spec §9.3). */
export function RoomMaintenanceButton({
  roomId,
  roomName,
  inMaintenance,
}: {
  roomId: string;
  roomName: string;
  inMaintenance: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const onClick = () => {
    startTransition(async () => {
      const result = await setRoomStatus({
        roomId,
        status: inMaintenance ? "AVAILABLE" : "MAINTENANCE",
      });
      if (result.ok) {
        toast.success(
          inMaintenance
            ? `${roomName} vuelve a estar disponible`
            : `${roomName} quedó en limpieza o mantenimiento`,
        );
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
    >
      {pending ? <Spinner size={15} /> : <IconWrench size={16} />}
      {inMaintenance
        ? "Marcar como disponible"
        : "Pasar a limpieza o mantenimiento"}
    </button>
  );
}

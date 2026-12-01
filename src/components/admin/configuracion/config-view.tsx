"use client";

import Link from "next/link";
import { useState } from "react";

import { Card, Notice } from "@/components/ui/primitives";
import { SegmentedControl } from "@/components/ui/controls";
import { IconInfo } from "@/components/ui/icons";
import { ExercisesTable } from "@/components/admin/configuracion/exercises-table";
import { ProfessionalsTable } from "@/components/admin/configuracion/professionals-table";
import { ServicesTable } from "@/components/admin/configuracion/services-table";
import { SettingsForm } from "@/components/admin/configuracion/settings-form";
import { SpacesTab } from "@/components/admin/configuracion/spaces-tab";
import { StaffTable } from "@/components/admin/configuracion/staff-table";
import type { ConfigBoard } from "@/server/queries/configuracion";

type Tab =
  | "usuarios"
  | "profesionales"
  | "servicios"
  | "espacios"
  | "ejercicios"
  | "politicas";

/** Usuarios y catálogos (spec §9.8). Seis secciones en pestañas. */
export function ConfigView({ board }: { board: ConfigBoard }) {
  const [tab, setTab] = useState<Tab>("usuarios");

  return (
    <div className="space-y-4">
      <SegmentedControl
        ariaLabel="Secciones de configuración"
        className="max-w-[760px]"
        value={tab}
        onChange={setTab}
        options={[
          { value: "usuarios", label: `Usuarios (${board.staff.length})` },
          {
            value: "profesionales",
            label: `Profesionales (${board.professionals.length})`,
          },
          { value: "servicios", label: `Servicios (${board.services.length})` },
          { value: "espacios", label: "Espacios" },
          { value: "ejercicios", label: `Ejercicios (${board.exercises.length})` },
          { value: "politicas", label: "Políticas" },
        ]}
      />

      {tab === "usuarios" && (
        <StaffTable staff={board.staff} branches={board.branchOptions} />
      )}

      {tab === "profesionales" && (
        <ProfessionalsTable
          professionals={board.professionals}
          staff={board.staff}
          branches={board.branchOptions}
        />
      )}

      {tab === "servicios" && <ServicesTable services={board.services} />}

      {tab === "espacios" && (
        <SpacesTab
          rooms={board.rooms}
          branches={board.branches}
          branchOptions={board.branchOptions}
        />
      )}

      {tab === "ejercicios" && <ExercisesTable exercises={board.exercises} />}

      {tab === "politicas" && <SettingsForm settings={board.settings} />}

      {/* Lo que se administra en otra pantalla, dicho aquí para que nadie lo
          busque en esta. Duplicar el catálogo de farmacia habría significado
          dos sitios donde cambiar un precio. */}
      {(tab === "servicios" || tab === "ejercicios") && (
        <Card className="p-5">
          <Notice tone="info" icon={<IconInfo size={17} />}>
            Los productos de farmacia y sus existencias se administran en{" "}
            <Link href="/admin/farmacia" className="font-semibold underline">
              Farmacia
            </Link>
            , junto a la cola de pedidos.
          </Notice>
        </Card>
      )}
    </div>
  );
}

"use client";

import { useMemo, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { shortDateTime } from "@/lib/format";
import type { Specialty } from "@/lib/enums";
import { Avatar, Notice } from "@/components/ui/primitives";
import { IconArrowRightLeft, IconEdit, IconLock } from "@/components/ui/icons";
import { SpecialtyCards } from "@/components/pro/record/specialty-cards";
import { ReferralModal } from "@/components/pro/record/referral-modal";
import { TabHistory } from "@/components/pro/record/tab-history";
import { TabNotes } from "@/components/pro/record/tab-notes";
import { TabDocuments } from "@/components/pro/record/tab-documents";
import { TabInstructions } from "@/components/pro/record/tab-instructions";
import { TabExercises } from "@/components/pro/record/tab-exercises";
import { TabPrescriptions } from "@/components/pro/record/tab-prescriptions";
import { TabLab } from "@/components/pro/record/tab-lab";
import { NutriTabs } from "@/components/pro/record/nutri-tabs";
import { PsicoTabs } from "@/components/pro/record/psico-tabs";
import type { RecordPage } from "@/server/queries/pro";

type TabKey =
  | "historia"
  | "notas"
  | "documentos"
  | "indicaciones"
  | "ejercicios"
  | "recetas"
  | "laboratorio"
  | "plan"
  | "diario"
  | "mediciones"
  | "buzon";

/** Expediente clínico del paciente (spec §8.2). */
export function RecordWorkspace({ data }: { data: RecordPage }) {
  const { patient, cards, own, shareOptions, targets } = data;
  const ownSpecialty = own?.specialty ?? null;

  const [tab, setTab] = useState<TabKey>("historia");
  const [referralOpen, setReferralOpen] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);

  const tabs = useMemo(() => buildTabs(ownSpecialty), [ownSpecialty]);

  const firstName = patient.name.split(" ")[0];
  // Psicología no puede originar referencias internas (spec §4.2 regla 4).
  const canRefer = ownSpecialty !== null && ownSpecialty !== "PSICO";

  const openNote = () => {
    setTab("notas");
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-5">
      {/* ------------------------------------------------------- Cabecera */}
      <header className="sv-card flex flex-wrap items-start gap-4 p-4">
        <Avatar
          initials={patient.initials}
          color={patient.avatarColor}
          size={56}
        />
        <div className="min-w-[220px] flex-1">
          <h1 className="font-display text-[24px] font-bold leading-tight text-navy">
            {patient.name}
          </h1>
          <ul className="mt-2 flex flex-wrap gap-1.5" role="list">
            <Chip>
              {patient.age} años · {patient.sexLabel}
            </Chip>
            <Chip>{patient.folio}</Chip>
            <Chip tone={patient.allergies ? "orange" : "neutral"}>
              {patient.allergies}
            </Chip>
            {patient.sessionLabel && <Chip tone="blue">{patient.sessionLabel}</Chip>}
          </ul>
          {patient.nextAppointmentAt && (
            <p className="mt-2 text-[12px] text-muted">
              Próxima cita contigo ·{" "}
              {shortDateTime(new Date(patient.nextAppointmentAt))}
            </p>
          )}
        </div>

        {own && (
          <div className="flex flex-wrap gap-2">
            {canRefer && (
              <button
                type="button"
                onClick={() => setReferralOpen(true)}
                className="sv-btn sv-btn-secondary h-11 min-h-11 px-4 text-[13px]"
              >
                <IconArrowRightLeft size={16} />
                Referencia interna
              </button>
            )}
            <button
              type="button"
              onClick={openNote}
              className="sv-btn sv-btn-primary h-11 min-h-11 px-4 text-[13px]"
            >
              <IconEdit size={16} />
              Nueva nota
            </button>
          </div>
        )}
      </header>

      {/* ------------------------------------------- Tarjetas por área */}
      <SpecialtyCards cards={cards} patientName={patient.name} />

      {/* --------------------------------------------------- Pestañas */}
      {own ? (
        <div ref={tabsRef} className="space-y-4">
          <div
            role="tablist"
            aria-label={`Expediente de ${own.specialtyLabel}`}
            className="sv-scroll-x flex gap-2 border-b border-line pb-px"
          >
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                id={`tab-${item.key}`}
                aria-selected={tab === item.key}
                aria-controls={`panel-${item.key}`}
                tabIndex={tab === item.key ? 0 : -1}
                onClick={() => setTab(item.key)}
                className={cn(
                  "sv-press relative min-h-11 whitespace-nowrap px-3.5 text-[13.5px] font-semibold transition-colors",
                  tab === item.key
                    ? "text-navy after:absolute after:inset-x-2 after:-bottom-px after:h-[3px] after:rounded-full after:bg-navy"
                    : "text-muted hover:text-navy",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id={`panel-${tab}`}
            aria-labelledby={`tab-${tab}`}
            tabIndex={0}
            className="animate-[var(--animate-enter)] focus-visible:outline-none"
          >
            {tab === "historia" && (
              <TabHistory
                patientId={patient.id}
                history={own.history}
                specialtyLabel={own.specialtyLabel}
              />
            )}
            {tab === "notas" && (
              <TabNotes patientId={patient.id} notes={own.notes} />
            )}
            {tab === "documentos" && (
              <TabDocuments
                patientId={patient.id}
                documents={own.documents}
              />
            )}
            {tab === "indicaciones" && (
              <TabInstructions
                patientId={patient.id}
                patientFirstName={firstName}
                instructions={own.instructions}
              />
            )}
            {tab === "ejercicios" && (
              <TabExercises
                patientId={patient.id}
                patientName={patient.name}
                program={own.program}
                catalog={own.exerciseCatalog}
                templates={own.routineTemplates}
              />
            )}
            {tab === "recetas" && (
              <TabPrescriptions
                patientId={patient.id}
                prescriptions={own.prescriptions}
              />
            )}
            {tab === "laboratorio" && (
              <TabLab patientId={patient.id} studies={own.labStudies} />
            )}
            {/* Las pestañas propias de Nutrición y Psicología viven en su
                propio archivo para no hacer de este un cajón de sastre. */}
            {(tab === "plan" || tab === "diario" || tab === "mediciones") && (
              <NutriTabs tab={tab} patientId={patient.id} patientFirstName={firstName} />
            )}
            {tab === "buzon" && (
              <PsicoTabs patientId={patient.id} patientFirstName={firstName} />
            )}
          </div>
        </div>
      ) : (
        <Notice tone="info" icon={<IconLock size={17} />} title="Sin expediente propio">
          Tienes acceso de solo lectura a lo que este paciente autorizó
          compartir contigo. Para abrir un expediente de tu área necesitas una
          cita registrada con {firstName}.
        </Notice>
      )}

      {own && canRefer && (
        <ReferralModal
          open={referralOpen}
          onClose={() => setReferralOpen(false)}
          patientId={patient.id}
          patientName={patient.name}
          shareOptions={shareOptions}
          targets={targets}
        />
      )}
    </div>
  );
}

function Chip({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "blue" | "orange";
}) {
  const tones = {
    neutral: "bg-bg-2 text-ink-2",
    blue: "bg-ice text-blue",
    orange: "bg-orange-bg text-orange-dark",
  } as const;
  return (
    <li className={cn("sv-badge", tones[tone])}>{children}</li>
  );
}

function buildTabs(
  specialty: Specialty | null,
): { key: TabKey; label: string }[] {
  const common: { key: TabKey; label: string }[] = [
    { key: "historia", label: "Historia clínica" },
    { key: "notas", label: "Notas de evolución" },
    { key: "documentos", label: "Documentos y fotos" },
    { key: "indicaciones", label: "Indicaciones" },
  ];

  switch (specialty) {
    case "FISIO":
      return [...common, { key: "ejercicios", label: "Ejercicios asignados" }];
    case "MEDICINA":
    case "ESPECIALIDADES":
      return [
        ...common,
        { key: "recetas", label: "Recetas" },
        { key: "laboratorio", label: "Órdenes de laboratorio" },
      ];
    case "NUTRI":
      return [
        ...common,
        { key: "plan", label: "Plan alimenticio" },
        { key: "diario", label: "Diario" },
        { key: "mediciones", label: "Mediciones" },
      ];
    case "PSICO":
      return [...common, { key: "buzon", label: "Buzón" }];
    default:
      return common;
  }
}

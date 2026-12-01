"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import {
  REFERRAL_VALIDITY_LABEL,
  REFERRAL_VALIDITIES,
  type ReferralValidity,
  type Specialty,
} from "@/lib/enums";
import { Checkbox, Field } from "@/components/ui/controls";
import { Notice, Spinner } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { IconCheck, IconLock, IconShield } from "@/components/ui/icons";
import { createReferral } from "@/server/actions/referrals";
import type { ReferralTargetDTO, ShareOptionDTO } from "@/server/queries/pro";

/**
 * Modal de referencia interna (spec §8.2).
 *
 * Solo ofrece contenido del expediente propio y con conteo real. Psicología
 * nunca aparece como contenido compartible ni como área destino, porque sus
 * notas están protegidas (spec §4.2 regla 4).
 */
export function ReferralModal({
  open,
  onClose,
  patientId,
  patientName,
  shareOptions,
  targets,
}: {
  open: boolean;
  onClose: () => void;
  patientId: string;
  patientName: string;
  shareOptions: ShareOptionDTO[];
  targets: ReferralTargetDTO[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const [specialty, setSpecialty] = useState<Specialty | "">(
    targets[0]?.specialty ?? "",
  );
  const [professionalId, setProfessionalId] = useState<string>(
    targets[0]?.professionals[0]?.id ?? "",
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [validity, setValidity] = useState<ReferralValidity>("90D");
  const [done, setDone] = useState(false);

  const target = useMemo(
    () => targets.find((t) => t.specialty === specialty) ?? null,
    [targets, specialty],
  );

  const reset = () => {
    setSelected([]);
    setReason("");
    setValidity("90D");
    setDone(false);
  };

  const close = () => {
    onClose();
    // Deja el formulario listo para la próxima referencia.
    setTimeout(reset, 200);
  };

  const toggle = (key: string) =>
    setSelected((current) =>
      current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key],
    );

  const onSubmit = () => {
    if (!specialty) {
      toast.error("Elige el área destino.");
      return;
    }
    const items = shareOptions
      .filter((option) => selected.includes(option.key))
      .flatMap((option) => option.items);

    startTransition(async () => {
      const result = await createReferral({
        patientId,
        toSpecialty: specialty,
        toProfessionalId: professionalId || undefined,
        reason,
        validity,
        items,
      });
      if (result.ok) {
        setDone(true);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const targetName =
    target?.professionals.find((p) => p.id === professionalId)?.name ??
    target?.label ??
    "el área destino";

  return (
    <Dialog
      open={open}
      onClose={close}
      width={660}
      title={done ? "Referencia enviada" : "Referencia interna"}
      subtitle={
        done
          ? `${patientName} recibirá la solicitud de autorización en su app.`
          : "Elige el área destino y qué información compartir. El resto del expediente permanece privado."
      }
      footer={
        done ? (
          <button type="button" onClick={close} className="sv-btn sv-btn-primary">
            Listo
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={close}
              className="sv-btn sv-btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={onSubmit}
              disabled={pending || selected.length === 0 || reason.trim().length < 5}
              className="sv-btn sv-btn-primary"
            >
              {pending && <Spinner size={16} />}
              Enviar referencia ({selected.length})
            </button>
          </>
        )
      }
    >
      {done ? (
        <Timeline targetName={targetName} />
      ) : (
        <div className="space-y-5">
          {targets.length === 0 ? (
            <Notice tone="warn">
              No hay áreas destino disponibles en este momento. Verifica con
              configuración que existan profesionales activos.
            </Notice>
          ) : (
            <Field label="Área destino" required>
              <select
                className="sv-input"
                value={specialty}
                onChange={(event) => {
                  const next = event.target.value as Specialty;
                  setSpecialty(next);
                  const found = targets.find((t) => t.specialty === next);
                  setProfessionalId(found?.professionals[0]?.id ?? "");
                }}
              >
                {targets.map((item) => (
                  <option key={item.specialty} value={item.specialty}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {target && target.professionals.length > 0 && (
            <Field label="Profesional asignado" required>
              <select
                className="sv-input"
                value={professionalId}
                onChange={(event) => setProfessionalId(event.target.value)}
              >
                {target.professionals.map((professional) => (
                  <option key={professional.id} value={professional.id}>
                    {professional.name}
                    {professional.subspecialty
                      ? ` · ${professional.subspecialty}`
                      : ""}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <fieldset>
            <legend className="mb-2 block text-[12.5px] font-semibold text-ink-2">
              Información a compartir
            </legend>
            {shareOptions.length === 0 ? (
              <p className="text-[13px] text-muted">
                Todavía no hay contenido en tu expediente que puedas compartir.
                Registra el diagnóstico o firma una nota de evolución.
              </p>
            ) : (
              <ul className="space-y-2" role="list">
                {shareOptions.map((option) => (
                  <li
                    key={option.key}
                    className={cn(
                      "rounded-[14px] border p-3 transition-colors",
                      selected.includes(option.key)
                        ? "border-blue bg-ice"
                        : "border-line bg-white",
                    )}
                  >
                    <Checkbox
                      size={24}
                      checked={selected.includes(option.key)}
                      onChange={() => toggle(option.key)}
                      label={option.label}
                    />
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

          <Field
            label="Motivo de la referencia"
            required
            hint="Mínimo cinco caracteres. El paciente lo verá al autorizar."
          >
            <textarea
              rows={3}
              className="sv-input resize-y"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Control de peso para disminuir carga lumbar"
            />
          </Field>

          <fieldset>
            <legend className="mb-2 block text-[12.5px] font-semibold text-ink-2">
              Vigencia del acceso
            </legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Vigencia del acceso">
              {REFERRAL_VALIDITIES.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={validity === option}
                  onClick={() => setValidity(option)}
                  className="sv-chip sv-press min-h-11"
                  data-active={validity === option}
                >
                  {REFERRAL_VALIDITY_LABEL[option]}
                </button>
              ))}
            </div>
          </fieldset>

          <Notice tone="info" icon={<IconShield size={17} />}>
            El acceso se activa solo cuando {patientName.split(" ")[0]} autoriza
            la referencia desde su app, es de solo lectura y queda registrado en
            su bitácora de accesos.
          </Notice>

          <Notice tone="warn" icon={<IconLock size={17} />}>
            Las notas de Psicología nunca se incluyen en una referencia interna,
            aunque formen parte del expediente del paciente.
          </Notice>
        </div>
      )}
    </Dialog>
  );
}

/** Línea de tiempo de la confirmación (spec §8.2). */
function Timeline({ targetName }: { targetName: string }) {
  const steps = [
    {
      title: "Referencia creada",
      detail: `Enviada a ${targetName}.`,
      state: "done" as const,
    },
    {
      title: "Esperando autorización del paciente",
      detail:
        "Recibió una notificación en su app. Hasta que autorice, el área destino solo ve su nombre, el área de origen y el motivo.",
      state: "current" as const,
    },
    {
      title: "Acceso de solo lectura",
      detail:
        "Al autorizar, el área destino podrá consultar únicamente lo que seleccionaste, durante la vigencia elegida.",
      state: "next" as const,
    },
  ];

  return (
    <ol className="space-y-0" role="list">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-3">
          <div className="flex flex-col items-center">
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                step.state === "done" && "bg-green text-white",
                step.state === "current" && "bg-navy text-white",
                step.state === "next" && "border border-line-2 bg-white text-muted",
              )}
              aria-hidden="true"
            >
              {step.state === "done" ? (
                <IconCheck size={15} strokeWidth={2.4} />
              ) : (
                <span className="text-[12px] font-bold">{index + 1}</span>
              )}
            </span>
            {index < steps.length - 1 && (
              <span className="h-full w-px flex-1 bg-line" aria-hidden="true" />
            )}
          </div>
          <div className="pb-5">
            <p className="text-[14px] font-bold text-navy">{step.title}</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
              {step.detail}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

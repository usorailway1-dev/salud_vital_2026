"use client";

import { useEffect, useState } from "react";

import { shortDate } from "@/lib/format";
import { SPECIALTY_LABEL } from "@/lib/enums";
import { Dialog } from "@/components/ui/sheet";
import { EmptyState, Notice, Spinner } from "@/components/ui/primitives";
import { IconEye, IconLock } from "@/components/ui/icons";
import { getSharedBundle, type SharedBundle } from "@/server/actions/referrals";

/**
 * Visor de lo que una referencia comparte (spec §8.2).
 *
 * El contenido lo entrega `getSharedBundle`, que vuelve a comprobar el permiso
 * en el servidor y deja el `AccessLog` de la consulta (spec §4.2 regla 5).
 */
export function SharedBundleDialog({
  referralId,
  open,
  onClose,
  patientName,
}: {
  referralId: string | null;
  open: boolean;
  onClose: () => void;
  patientName?: string;
}) {
  // Guardamos el resultado junto con la referencia que lo produjo: así el
  // estado de carga se deriva y no hace falta tocarlo dentro del efecto.
  const [result, setResult] = useState<{
    referralId: string;
    bundle: SharedBundle | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!open || !referralId) return;
    let active = true;

    getSharedBundle(referralId).then((response) => {
      if (!active) return;
      setResult(
        response.ok
          ? { referralId, bundle: response.bundle, error: null }
          : { referralId, bundle: null, error: response.error },
      );
    });

    return () => {
      active = false;
    };
  }, [open, referralId]);

  const current = result?.referralId === referralId ? result : null;
  const bundle = current?.bundle ?? null;
  const error = current?.error ?? null;
  const loading = open && referralId !== null && current === null;

  const metadata = bundle
    ? `Compartido el ${shortDate(new Date(bundle.sharedAt))} · vigencia ${
        bundle.validityDays !== null
          ? `${bundle.validityDays} días`
          : "hasta el alta"
      } · solo lectura`
    : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width={660}
      title="Información compartida por referencia"
      subtitle={
        bundle
          ? `Expediente de ${SPECIALTY_LABEL[bundle.fromSpecialty]}${
              patientName ? ` · ${patientName}` : ""
            }`
          : "Consultando lo que el paciente autorizó compartir"
      }
      footer={
        <button type="button" onClick={onClose} className="sv-btn sv-btn-secondary">
          Cerrar
        </button>
      }
    >
      {loading && (
        <div className="flex items-center gap-2.5 py-8 text-[13px] text-muted">
          <Spinner size={18} className="text-blue" />
          Abriendo la información compartida…
        </div>
      )}

      {error && !loading && (
        <Notice tone="warn" icon={<IconLock size={17} />} title="Sin acceso">
          {error}
        </Notice>
      )}

      {bundle && !loading && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-[14px] bg-ice px-3.5 py-3 text-[12.5px] font-semibold text-navy">
            <span className="mt-px shrink-0 text-blue" aria-hidden="true">
              <IconEye size={17} />
            </span>
            <p>{metadata}</p>
          </div>

          {bundle.items.length === 0 ? (
            <EmptyState
              title="Esta referencia no tiene contenido disponible"
              description="El profesional de origen aún no registra la información seleccionada."
            />
          ) : (
            bundle.items.map((item) => (
              <section
                key={item.kind}
                className="overflow-hidden rounded-[16px] border border-line"
              >
                <h3 className="sv-label border-b border-line bg-table-head px-4 py-2.5 text-muted">
                  {item.label}
                </h3>
                {item.entries.length === 0 ? (
                  <p className="px-4 py-3 text-[13px] text-muted">
                    Sin elementos registrados.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {item.entries.map((entry, index) => (
                      <li key={`${item.kind}-${index}`} className="px-4 py-3">
                        <p className="text-[13.5px] font-bold text-navy">
                          {entry.title}
                        </p>
                        <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-ink-2">
                          {entry.detail}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}

          <p className="text-[11.5px] leading-relaxed text-muted">
            Esta consulta quedó registrada en la bitácora de accesos del
            paciente. El contenido es de solo lectura y no puede modificarse
            desde tu área.
          </p>
        </div>
      )}
    </Dialog>
  );
}

"use client";

import { useState, useTransition } from "react";

import { Card, CardTitle, Spinner } from "@/components/ui/primitives";
import { Field, SubmitButton } from "@/components/ui/controls";
import { BottomSheet } from "@/components/ui/sheet";
import { IconCheck, IconDownload, IconShield } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { exportMyData, requestDataCancellation } from "@/server/actions/profile";

/**
 * Derechos ARCO (spec §13): exportar los datos en JSON y solicitar la
 * cancelación. El expediente clínico no se borra —la NOM-004 obliga a
 * conservarlo—, así que la solicitud se turna al responsable de datos.
 */
export function ArcoSection() {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [exported, setExported] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  const onExport = () => {
    startTransition(async () => {
      const result = await exportMyData();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const blob = new Blob([result.json], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExported(true);
      toast.success("Descargamos tus datos en un archivo JSON.");
    });
  };

  const onRequestCancellation = (event: React.FormEvent) => {
    event.preventDefault();
    startTransition(async () => {
      const result = await requestDataCancellation(note);
      if (result.ok) {
        setSheetOpen(false);
        setNote("");
        setSent(result.message);
        toast.success("Registramos tu solicitud.");
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <Card className="p-4">
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <IconShield size={17} className="text-blue" />
          Tus derechos sobre tus datos
        </span>
      </CardTitle>

      <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">
        La Ley Federal de Protección de Datos Personales en Posesión de los
        Particulares te da derecho a acceder, rectificar, cancelar y oponerte al
        tratamiento de tus datos (derechos ARCO).
      </p>

      <div className="mt-3 space-y-2">
        <button
          type="button"
          onClick={onExport}
          disabled={pending}
          className="sv-btn sv-btn-secondary w-full"
        >
          {pending ? (
            <Spinner size={16} />
          ) : exported ? (
            <IconCheck size={17} strokeWidth={2.4} />
          ) : (
            <IconDownload size={17} />
          )}
          {exported ? "Datos descargados" : "Exportar mis datos (JSON)"}
        </button>

        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="sv-btn sv-btn-secondary w-full"
        >
          Solicitar la cancelación de mis datos
        </button>
      </div>

      {sent && (
        <p
          role="status"
          className="mt-3 rounded-[12px] bg-green-bg p-3 text-[12.5px] font-semibold leading-relaxed text-green"
        >
          {sent}
        </p>
      )}

      <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
        La cancelación no borra tu expediente clínico de inmediato: la
        NOM-004-SSA3-2012 obliga a conservarlo durante el plazo que marca la
        ley. Lo que hacemos es restringir su uso, dejar de contactarte y
        eliminar lo que no sea obligatorio conservar. También puedes escribir a
        privacidad@saludvital.mx.
      </p>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Solicitar la cancelación"
        subtitle="El responsable de datos personales te responderá por correo."
      >
        <form className="space-y-3 pb-2" onSubmit={onRequestCancellation}>
          <Field
            label="Cuéntanos qué necesitas"
            hint="Por ejemplo: qué datos quieres cancelar y por qué."
          >
            <textarea
              rows={4}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              className="sv-input h-auto py-2.5"
            />
          </Field>
          <SubmitButton
            pending={pending}
            pendingLabel="Enviando…"
            className="w-full"
          >
            Enviar solicitud
          </SubmitButton>
        </form>
      </BottomSheet>
    </Card>
  );
}

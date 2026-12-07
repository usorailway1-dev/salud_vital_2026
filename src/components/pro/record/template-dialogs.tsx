"use client";

import { useMemo, useState, useTransition } from "react";

import { cn } from "@/lib/cn";
import { normalizeForSearch } from "@/lib/patients";
import { Badge, EmptyState, Notice, Spinner } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/sheet";
import { Checkbox, Field, SubmitButton } from "@/components/ui/controls";
import { IconAlert, IconInfo, IconLayers, IconSearch } from "@/components/ui/icons";
import { loadRoutineTemplate, saveRoutineTemplate } from "@/server/actions/plantillas";
import type { TemplateRow } from "@/server/actions/plantillas";
import type { RoutineTemplateOption } from "@/server/queries/pro";

/**
 * Elegir una plantilla de partida (spec §8.2).
 *
 * Carga sus ejercicios en el editor y ahí termina su papel: lo que se ajuste
 * después es la rutina de ese paciente, no la plantilla. Por eso el aviso dice
 * expresamente que la plantilla no se toca.
 */
export function PickTemplateDialog({
  templates,
  hayRutina,
  onClose,
  onPick,
}: {
  templates: RoutineTemplateOption[];
  /** Ya hay ejercicios en el editor: cargar una plantilla los reemplaza. */
  hayRutina: boolean;
  onClose: () => void;
  onPick: (name: string, rows: TemplateRow[]) => void;
}) {
  const [term, setTerm] = useState("");
  const [cargando, setCargando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibles = useMemo(() => {
    const needle = normalizeForSearch(term);
    if (!needle) return templates;
    return templates.filter((t) =>
      normalizeForSearch(t.name).includes(needle),
    );
  }, [templates, term]);

  const elegir = async (template: RoutineTemplateOption) => {
    setError(null);
    setCargando(template.id);
    const result = await loadRoutineTemplate(template.id);
    setCargando(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onPick(result.name, result.rows);
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Partir de una plantilla"
      subtitle="Carga sus ejercicios y ajústalos para este paciente."
      width={640}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="sv-btn sv-btn-secondary px-4"
        >
          Cancelar
        </button>
      }
    >
      <div className="space-y-3">
        {error && (
          <Notice tone="danger" icon={<IconAlert size={16} />}>
            <span role="alert">{error}</span>
          </Notice>
        )}

        {hayRutina && (
          <Notice tone="warn" icon={<IconAlert size={16} />}>
            La rutina que tiene ahora este paciente se reemplazará por la de la
            plantilla. Todavía no se envía nada: puedes ajustarla antes.
          </Notice>
        )}

        <Notice tone="info" icon={<IconInfo size={16} />}>
          Lo que ajustes después es la rutina de este paciente. La plantilla se
          queda como está para los demás.
        </Notice>

        {templates.length > 6 && (
          <div className="relative">
            <span
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
              aria-hidden="true"
            >
              <IconSearch size={18} />
            </span>
            <input
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Busca una plantilla"
              aria-label="Buscar plantilla"
              className="sv-input pl-11"
            />
          </div>
        )}

        {visibles.length === 0 ? (
          <EmptyState
            icon={<IconLayers size={22} />}
            title={
              templates.length === 0
                ? "Todavía no hay plantillas"
                : "Ninguna plantilla con ese nombre"
            }
            description={
              templates.length === 0
                ? "Arma una rutina y guárdala como plantilla para reutilizarla."
                : "Prueba con otra palabra."
            }
          />
        ) : (
          <ul
            role="list"
            aria-label="Plantillas disponibles"
            className="max-h-[44vh] space-y-1.5 overflow-y-auto pr-1"
          >
            {visibles.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  disabled={cargando !== null}
                  onClick={() => elegir(template)}
                  className={cn(
                    "sv-press flex w-full items-center gap-3 rounded-[14px] border border-line bg-white p-3 text-left transition-colors hover:bg-bg",
                    cargando === template.id && "opacity-70",
                  )}
                >
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-ice text-blue"
                    aria-hidden="true"
                  >
                    {cargando === template.id ? (
                      <Spinner size={16} />
                    ) : (
                      <IconLayers size={18} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-bold text-navy">
                        {template.name}
                      </span>
                      {template.mine && <Badge tone="blue">Tuya</Badge>}
                    </span>
                    <span className="block text-[11.5px] text-muted">
                      {template.exerciseCount}{" "}
                      {template.exerciseCount === 1 ? "ejercicio" : "ejercicios"}
                      {template.description
                        ? ` · ${recortar(template.description)}`
                        : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function recortar(texto: string, max = 90): string {
  const limpio = texto.trim();
  return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio;
}

/* ------------------------------------------------- Guardar como plantilla */

/**
 * Guarda la rutina que está en el editor como plantilla reutilizable.
 *
 * El nombre se propone, no se impone: "Cervicales - Mariana López" vale si de
 * verdad quieres esa variante a mano, pero lo habitual es nombrarla por el
 * protocolo. Un listado con el nombre de cada paciente deja de servir para
 * buscar —es lo que le pasó a PROET— y por eso el aviso lo dice.
 */
export function SaveTemplateDialog({
  sugerencia,
  exercises,
  onClose,
}: {
  sugerencia: string;
  exercises: {
    exerciseId: string;
    sets: number;
    repsOrTime: string;
    rest?: string;
    rhythm?: string;
    side?: string;
    notes?: string;
  }[];
  onClose: () => void;
}) {
  const [name, setName] = useState(sugerencia);
  const [overwrite, setOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const guardar = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveRoutineTemplate({ name, exercises, overwrite });
      if (result.ok) {
        setHecho(result.message);
      } else {
        setError(result.error);
      }
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title="Guardar como plantilla"
      subtitle={`${exercises.length} ${exercises.length === 1 ? "ejercicio" : "ejercicios"}`}
      width={520}
      footer={
        hecho ? (
          <button
            type="button"
            onClick={onClose}
            className="sv-btn sv-btn-primary px-5"
          >
            Listo
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="sv-btn sv-btn-secondary px-4"
            >
              Cancelar
            </button>
            <SubmitButton
              type="button"
              onClick={guardar}
              pending={pending}
              pendingLabel="Guardando…"
              className="px-5"
            >
              Guardar plantilla
            </SubmitButton>
          </>
        )
      }
    >
      {hecho ? (
        <Notice tone="success">{hecho}</Notice>
      ) : (
        <div className="space-y-4">
          {error && (
            <Notice tone="danger" icon={<IconAlert size={16} />}>
              <span role="alert">{error}</span>
            </Notice>
          )}

          <Field
            label="Nombre de la plantilla"
            hint="Nómbrala por el protocolo, no por el paciente: así la encuentras cuando llegue el siguiente caso igual."
            required
          >
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              className="sv-input"
              placeholder="Cervicales · fase inicial"
            />
          </Field>

          <div className="rounded-[14px] bg-bg-2 p-3.5">
            <Checkbox
              checked={overwrite}
              onChange={setOverwrite}
              label="Reemplazar si ya tengo una con ese nombre"
              description="Solo afecta a tus plantillas. Las de la clínica no se tocan."
            />
          </div>

          <p className="text-[12px] leading-relaxed text-muted">
            La rutina del paciente se envía aparte, con «Enviar rutina a la
            app». Guardar la plantilla no se la manda a nadie.
          </p>
        </div>
      )}
    </Dialog>
  );
}

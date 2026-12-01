"use client";

import { useEffect, useRef, useState } from "react";

import { IconCheck, IconPause, IconPlay, IconRefresh } from "@/components/ui/icons";

/**
 * Guía visual del ejercicio de respiración 4-7-8 (spec §7.7).
 *
 * Ciclo de 19 s: 4 s inhalar, 7 s sostener, 8 s exhalar. El círculo se expande
 * durante la inhalación, se mantiene en la retención y se contrae al exhalar.
 *
 * Con `prefers-reduced-motion` activo el círculo no se anima: queda el conteo
 * grande de la fase, que es la información que de verdad hace falta.
 */

const PHASES = [
  { label: "Inhala", seconds: 4 },
  { label: "Sostén", seconds: 7 },
  { label: "Exhala", seconds: 8 },
] as const;

const CYCLE_MS = PHASES.reduce((total, p) => total + p.seconds, 0) * 1000;
const TOTAL_CYCLES = 4;
const FULL_MS = CYCLE_MS * TOTAL_CYCLES;
const TICK_MS = 100;

const MIN_SCALE = 0.56;
const MAX_SCALE = 1;

type Frame = {
  label: string;
  /** Segundos que faltan de la fase actual. */
  remaining: number;
  scale: number;
};

function frameAt(elapsedMs: number): Frame {
  const within = elapsedMs % CYCLE_MS;
  let start = 0;

  for (const [index, phase] of PHASES.entries()) {
    const end = start + phase.seconds * 1000;
    if (within < end) {
      const progress = (within - start) / (phase.seconds * 1000);
      const span = MAX_SCALE - MIN_SCALE;
      return {
        label: phase.label,
        remaining: phase.seconds - Math.floor((within - start) / 1000),
        scale:
          index === 0
            ? MIN_SCALE + span * progress
            : index === 1
              ? MAX_SCALE
              : MAX_SCALE - span * progress,
      };
    }
    start = end;
  }

  return { label: PHASES[0].label, remaining: PHASES[0].seconds, scale: MIN_SCALE };
}

export function BreathingGuide() {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const progress = useRef(0);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // El avance vive en una ref y el estado solo lo refleja: así pausar,
  // continuar y reiniciar no dependen del orden de los efectos.
  useEffect(() => {
    if (!running) return;
    let last = performance.now();

    const id = window.setInterval(() => {
      const now = performance.now();
      progress.current = Math.min(FULL_MS, progress.current + (now - last));
      last = now;
      setElapsed(progress.current);
      if (progress.current >= FULL_MS) setRunning(false);
    }, TICK_MS);

    return () => window.clearInterval(id);
  }, [running]);

  const finished = elapsed >= FULL_MS;
  const frame = frameAt(finished ? 0 : elapsed);
  const cycle = Math.min(TOTAL_CYCLES, Math.floor(elapsed / CYCLE_MS) + 1);

  const toggle = () => {
    if (finished) {
      progress.current = 0;
      setElapsed(0);
    }
    setRunning((value) => !value);
  };

  const restart = () => {
    setRunning(false);
    progress.current = 0;
    setElapsed(0);
  };

  const status = finished
    ? "Completaste los 4 ciclos"
    : running
      ? frame.label
      : elapsed > 0
        ? "En pausa"
        : "Listo para empezar";

  return (
    <section
      aria-label="Guía del ejercicio de respiración 4-7-8"
      className="rounded-[18px] bg-orange-bg px-4 py-5 text-center"
    >
      <div
        className="relative mx-auto flex h-[180px] w-[180px] items-center justify-center"
        aria-hidden="true"
      >
        <span className="absolute h-[180px] w-[180px] rounded-full border-2 border-orange/25" />
        {!reducedMotion && (
          <span
            className="absolute h-[180px] w-[180px] rounded-full bg-orange/15"
            style={{
              transform: `scale(${frame.scale.toFixed(3)})`,
              transition: `transform ${TICK_MS}ms linear`,
            }}
          />
        )}
        <span className="relative flex flex-col items-center text-orange-dark">
          {finished ? (
            <IconCheck size={44} strokeWidth={2.2} />
          ) : (
            <span className="font-display text-[40px] font-bold leading-none tabular-nums">
              {frame.remaining}
            </span>
          )}
          <span className="mt-1 text-[12.5px] font-semibold">
            {finished ? "Terminaste" : frame.label}
          </span>
        </span>
      </div>

      {/* El temporizador anuncia la fase, no el conteo: repetir el número cada
          décima de segundo volvería ilegible el lector de pantalla. */}
      <p aria-live="polite" className="mt-3 text-[14px] font-bold text-orange-dark">
        {status}
      </p>
      <p className="mt-0.5 text-[12.5px] text-ink-2">
        {finished
          ? "Puedes repetirlo cuando lo necesites."
          : `Ciclo ${cycle} de ${TOTAL_CYCLES} · inhala 4, sostén 7, exhala 8`}
      </p>

      <div className="mt-4 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={toggle}
          className="sv-btn sv-btn-primary h-11 min-h-11 px-5 text-[13.5px]"
        >
          {running ? <IconPause size={17} /> : <IconPlay size={17} />}
          {running
            ? "Pausar"
            : elapsed > 0 && !finished
              ? "Continuar"
              : "Iniciar"}
        </button>
        {elapsed > 0 && (
          <button
            type="button"
            onClick={restart}
            aria-label="Reiniciar el ejercicio"
            className="sv-tap sv-press flex items-center justify-center rounded-[14px] border border-line-2 bg-white text-navy"
          >
            <IconRefresh size={18} />
          </button>
        )}
      </div>
    </section>
  );
}

import { ChevronMotif, ProgressRing } from "@/components/ui/primitives";

/**
 * Tarjeta navy del programa con el anillo "{hechos}/{total}" (spec §7.5).
 * El conteo llega desde el tablero de la rutina para que el anillo se mueva
 * en cuanto el paciente marca un ejercicio.
 */
export function ProgramCard({
  programName,
  weekLabel,
  todayLabel,
  doneCount,
  total,
}: {
  programName: string;
  weekLabel: string;
  todayLabel: string;
  doneCount: number;
  total: number;
}) {
  return (
    <section
      aria-label="Tu programa de rehabilitación"
      className="relative overflow-hidden rounded-[22px] bg-navy p-5 text-white"
    >
      <ChevronMotif className="absolute -right-7 -top-4 h-[150px] w-[112px] opacity-40" />

      <div className="relative flex items-center gap-4">
        <ProgressRing
          value={doneCount}
          total={total}
          size={74}
          stroke={7}
          textClassName="text-white text-[17px]"
        />

        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-sky">{weekLabel}</p>
          <h2 className="mt-0.5 font-display text-[20px] font-bold leading-tight">
            {programName}
          </h2>
          <p className="mt-1 text-[12.5px] text-white/85">{todayLabel}</p>
        </div>
      </div>
    </section>
  );
}

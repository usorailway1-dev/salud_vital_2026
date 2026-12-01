import { Skeleton } from "@/components/ui/primitives";

/** Esqueleto de la rutina mientras llega el programa del paciente. */
export function RoutineSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <Skeleton className="h-[122px] rounded-[22px]" />
      <Skeleton className="h-3 w-32 rounded-full" />
      <div className="space-y-2.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-[78px] rounded-[18px]" />
        ))}
      </div>
    </div>
  );
}

/** Esqueleto de la tarjeta "Próxima sesión". */
export function NextSessionSkeleton() {
  return <Skeleton className="h-[160px] rounded-[18px]" />;
}

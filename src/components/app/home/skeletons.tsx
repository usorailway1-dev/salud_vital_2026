import { Card, Skeleton } from "@/components/ui/primitives";

/** Esqueletos con la forma real de cada tarjeta de Inicio (spec §14). */

export function PromoSkeleton() {
  return (
    <div className="px-5">
      <Skeleton className="h-[158px] w-full rounded-[20px]" />
    </div>
  );
}

export function NextAppointmentSkeleton() {
  return (
    <div className="px-5">
      <Card className="space-y-4 p-4">
        <div className="flex items-center gap-3.5">
          <Skeleton className="h-[58px] w-[52px] rounded-[14px]" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
        <Skeleton className="h-12 w-full rounded-[14px]" />
      </Card>
    </div>
  );
}

export function EvolutionSkeleton() {
  return (
    <div className="px-5">
      <Card className="space-y-4 p-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-[46px] w-full rounded-[14px]" />
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-[150px] w-full rounded-[14px]" />
      </Card>
    </div>
  );
}

export function UpdatesSkeleton() {
  return (
    <div className="space-y-2.5 px-5">
      <Skeleton className="h-4 w-32" />
      {[0, 1, 2].map((i) => (
        <Card key={i} className="flex items-center gap-3 p-3.5">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </Card>
      ))}
    </div>
  );
}

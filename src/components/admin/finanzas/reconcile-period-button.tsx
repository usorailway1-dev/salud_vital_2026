"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconCheck } from "@/components/ui/icons";
import { reconcilePeriod } from "@/server/actions/admin";
import type { Period } from "@/server/queries/admin";

/** Conciliación del periodo completo contra el proveedor (spec §9.2). */
export function ReconcilePeriodButton({
  period,
  pendingCount,
}: {
  period: Period;
  pendingCount: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const onClick = () => {
    startTransition(async () => {
      const result = await reconcilePeriod(period);
      if (result.ok) {
        toast.success(
          result.count === 1
            ? "1 movimiento conciliado"
            : `${result.count} movimientos conciliados`,
        );
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending || pendingCount === 0}
      className="sv-btn sv-btn-secondary h-11 min-h-11 text-[13px]"
    >
      {pending ? <Spinner size={15} /> : <IconCheck size={16} />}
      {pending ? "Conciliando…" : `Conciliar ${pendingCount} movimientos`}
    </button>
  );
}

import { NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { actorOf } from "@/lib/access";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { dayKey } from "@/lib/format";
import {
  loadMovements,
  parsePeriod,
  periodRange,
  PERIOD_LABEL,
} from "@/server/queries/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Corte de caja en CSV (spec §9.2).
 * Solo Dirección y superadministración; queda registrado en la bitácora.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("No autorizado", { status: 401 });

  const decision = can(actorOf(user), "admin:read", {
    type: "admin",
    area: "finanzas",
  });
  if (!decision.allowed) {
    return new Response(decision.reason ?? "Sin acceso", { status: 403 });
  }

  const period = parsePeriod(
    request.nextUrl.searchParams.get("periodo") ?? undefined,
  );
  const range = periodRange(period);
  const rows = await loadMovements(range, { method: "todos", state: "todos" });

  const header = [
    "Fecha",
    "Hora",
    "Paciente",
    "Expediente",
    "Servicio",
    "Método de pago",
    "Monto MXN",
    "Estado",
    "Cajero",
  ];

  const body = rows.map((row) => [
    row.dateLabel,
    row.timeLabel,
    row.patientName,
    row.patientFolio,
    row.serviceName,
    row.methodLabel,
    String(row.amount),
    row.stateLabel,
    row.cashierName ?? "—",
  ]);

  const paid = rows.filter((r) => r.paid);
  const sum = (filter: (r: (typeof rows)[number]) => boolean) =>
    rows.filter(filter).reduce((total, r) => total + r.amount, 0);

  const totals: string[][] = [
    [],
    ["Resumen del corte"],
    ["Periodo", `${PERIOD_LABEL[period]} · ${range.label}`],
    ["Movimientos", String(rows.length)],
    ["Pagos en línea", String(sum((r) => r.paid && r.method === "CARD_ONLINE"))],
    ["Efectivo", String(sum((r) => r.paid && r.method === "CASH"))],
    ["Terminal", String(sum((r) => r.paid && r.method === "TERMINAL"))],
    ["Saldo a favor aplicado", String(sum((r) => r.paid && r.method === "CREDIT"))],
    ["Total cobrado", String(sum((r) => r.paid))],
    ["Pendiente de cobro", String(sum((r) => !r.paid))],
    ["Transacciones cobradas", String(paid.length)],
    ["Generado", new Date().toISOString()],
    ["Generado por", user.name],
  ];

  const csv = [header, ...body, ...totals]
    .map((line) => line.map(escapeCsv).join(","))
    .join("\r\n");

  await audit({
    actorId: user.id,
    action: "CASH_CUT_EXPORTED",
    entityType: "Payment",
    detail: { period, rows: rows.length },
  });

  // BOM para que Excel en español reconozca los acentos.
  const payload = `﻿${csv}`;
  const filename = `corte-de-caja-${period}-${dayKey(new Date())}.csv`;

  return new Response(payload, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

function escapeCsv(value: string): string {
  const text = value ?? "";
  return `"${text.replace(/"/g, '""')}"`;
}

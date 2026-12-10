import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/db";
import {
  getCurrentUser,
  homePathFor,
  SIN_ACCESO,
  type SessionUser,
} from "@/lib/auth";
import { actorOf } from "@/lib/access";
import { can, type AdminResource } from "@/lib/permissions";
import { BLOCKING_STATUSES } from "@/lib/scheduling";
import {
  APPOINTMENT_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  RECONCILIATION_LABEL,
  ROOM_KIND_LABEL,
  SPECIALTY_LABEL,
  SPECIALTY_SHORT,
  type AppointmentStatus,
  type PaymentMethodKind,
  type RoomKind,
  type Specialty,
} from "@/lib/enums";
import {
  addDays,
  clinicDateParts,
  clinicWallTime,
  dayKey,
  endOfDay,
  minutesInDay,
  shortDate,
  startOfDay,
  startOfWeek,
  time,
  toHHMM,
  weekdayInTz,
  weekdayShort,
} from "@/lib/format";

/**
 * Consultas del panel administrativo (spec §9).
 *
 * Regla transversal (spec §4.2 regla 7): aquí solo se leen citas, pagos y
 * ocupación. Ninguna consulta de este módulo toca expedientes, notas,
 * diagnósticos ni resultados.
 */

export type AdminArea = AdminResource["area"];

/** Estados que ocupan agenda y espacio. */
const BUSY_STATUSES = [...BLOCKING_STATUSES] as AppointmentStatus[];

/** Estados que cuentan como cita confirmada (por app o por QR). */
const CONFIRMED_STATUSES: AppointmentStatus[] = [
  "CONFIRMED",
  "CHECKED_IN",
  "IN_CONSULTATION",
  "COMPLETED",
];

// ------------------------------------------------------------- Autorización

/** Sesión del panel; redirige si no hay permiso de lectura en el área. */
export async function requireAdminArea(area: AdminArea): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const decision = can(actorOf(user), "admin:read", { type: "admin", area });
  if (!decision.allowed) redirect("/admin");
  return user;
}

export function canAdmin(
  user: SessionUser,
  action: "admin:read" | "admin:write",
  area: AdminArea,
): boolean {
  return can(actorOf(user), action, { type: "admin", area }).allowed;
}

/** Orden del menú lateral (spec §9). */
export const ADMIN_AREA_ORDER: AdminArea[] = [
  "operacion",
  "finanzas",
  "consultorios",
  "marketing",
  "recepcion",
  "farmacia",
  "laboratorio",
  "configuracion",
];

export const ADMIN_AREA_LABEL: Record<AdminArea, string> = {
  operacion: "Operación",
  finanzas: "Finanzas",
  consultorios: "Consultorios",
  marketing: "Marketing",
  recepcion: "Recepción",
  farmacia: "Farmacia",
  laboratorio: "Laboratorio",
  configuracion: "Usuarios y catálogos",
};

/** Áreas que el usuario puede leer, en el orden del menú. */
export function allowedAdminAreas(user: SessionUser): AdminArea[] {
  return ADMIN_AREA_ORDER.filter((area) => canAdmin(user, "admin:read", area));
}

/**
 * A dónde sale quien entra al panel sin poder leer ninguna área.
 *
 * Su inicio, salvo que su inicio sea otra vez el panel: sin áreas legibles,
 * cualquier `/admin/…` lo devolvería aquí y el rebote no terminaría nunca.
 */
export function adminFallback(user: SessionUser): string {
  const destino = homePathFor(user);
  return destino && !destino.startsWith("/admin") ? destino : SIN_ACCESO;
}

export type BranchOption = { id: string; name: string; address: string };

/** Sucursales visibles para el usuario (selector del pie del menú). */
export async function getUserBranches(
  user: SessionUser,
): Promise<BranchOption[]> {
  const branches = await prisma.branch.findMany({
    where: user.branchIds.length > 0 ? { id: { in: user.branchIds } } : {},
    orderBy: { name: "asc" },
    select: { id: true, name: true, address: true },
  });
  if (branches.length > 0) return branches;
  return prisma.branch.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, address: true },
  });
}

/** Cookie con la sucursal elegida cuando el usuario tiene varias. */
export const BRANCH_COOKIE = "sv_branch";

export async function getActiveBranch(
  user: SessionUser,
): Promise<{ branches: BranchOption[]; active: BranchOption | null }> {
  const branches = await getUserBranches(user);
  if (branches.length === 0) return { branches, active: null };
  const jar = await cookies();
  const chosen = jar.get(BRANCH_COOKIE)?.value;
  const active = branches.find((b) => b.id === chosen) ?? branches[0];
  return { branches, active };
}

// ------------------------------------------------------------------ Periodo

export const PERIODS = ["hoy", "semana", "mes"] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABEL: Record<Period, string> = {
  hoy: "Hoy",
  semana: "Semana",
  mes: "Mes",
};

export function parsePeriod(value: string | undefined): Period {
  return PERIODS.includes(value as Period) ? (value as Period) : "hoy";
}

export type PeriodRange = {
  period: Period;
  from: Date;
  to: Date;
  /** "Hoy · Miércoles 25 de noviembre", "Semana del 23 al 29 de noviembre"… */
  label: string;
  buckets: { label: string; from: Date; to: Date }[];
};

function startOfMonth(date: Date): Date {
  const { year, month } = clinicDateParts(date);
  return clinicWallTime(year, month, 1, 0, 0);
}

function endOfMonth(date: Date): Date {
  const { year, month } = clinicDateParts(date);
  const firstOfNext =
    month === 12
      ? clinicWallTime(year + 1, 1, 1, 0, 0)
      : clinicWallTime(year, month + 1, 1, 0, 0);
  return new Date(firstOfNext.getTime() - 1);
}

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export function periodRange(period: Period, now = new Date()): PeriodRange {
  if (period === "hoy") {
    const from = startOfDay(now);
    const to = endOfDay(now);
    const buckets: PeriodRange["buckets"] = [];
    // Jornada de la clínica: 08:00 a 20:00 (spec §6.1).
    for (let hour = 8; hour <= 20; hour++) {
      const bucketFrom = new Date(from.getTime() + hour * 3_600_000);
      buckets.push({
        label: String(hour).padStart(2, "0"),
        from: bucketFrom,
        to: new Date(bucketFrom.getTime() + 3_600_000),
      });
    }
    const { day, month } = clinicDateParts(now);
    return {
      period,
      from,
      to,
      label: `${weekdayShort(now)} ${day} de ${MONTHS[month - 1]}`,
      buckets,
    };
  }

  if (period === "semana") {
    const from = startOfWeek(now);
    const to = new Date(startOfDay(addDays(from, 6)).getTime() + 86_400_000 - 1);
    const buckets: PeriodRange["buckets"] = [];
    for (let offset = 0; offset < 7; offset++) {
      const dayFrom = startOfDay(addDays(from, offset));
      buckets.push({
        label: weekdayShort(dayFrom),
        from: dayFrom,
        to: new Date(dayFrom.getTime() + 86_400_000 - 1),
      });
    }
    const a = clinicDateParts(from);
    const b = clinicDateParts(to);
    return {
      period,
      from,
      to,
      label:
        a.month === b.month
          ? `Del ${a.day} al ${b.day} de ${MONTHS[a.month - 1]}`
          : `Del ${a.day} de ${MONTHS[a.month - 1]} al ${b.day} de ${MONTHS[b.month - 1]}`,
      buckets,
    };
  }

  const from = startOfMonth(now);
  const to = endOfMonth(now);
  const buckets: PeriodRange["buckets"] = [];
  let cursor = from;
  let week = 1;
  while (cursor < to) {
    const weekEnd = new Date(
      Math.min(startOfWeek(addDays(cursor, 7)).getTime() - 1, to.getTime()),
    );
    buckets.push({ label: `Sem ${week}`, from: cursor, to: weekEnd });
    cursor = new Date(weekEnd.getTime() + 1);
    week++;
  }
  const { year, month } = clinicDateParts(now);
  return {
    period,
    from,
    to,
    label: `${MONTHS[month - 1].replace(/^./, (c) => c.toUpperCase())} ${year}`,
    buckets,
  };
}

// ---------------------------------------------------------------- Operación

export type OpsKpis = {
  range: PeriodRange;
  activePatients: number;
  scheduled: number;
  confirmed: number;
  confirmedByQr: number;
  cancelled: number;
  cancelRate: number;
  chart: { groups: string[]; confirmed: number[]; cancelled: number[] };
};

export async function getOpsKpis(
  period: Period,
  now = new Date(),
): Promise<OpsKpis> {
  const range = periodRange(period, now);

  const appointments = await prisma.appointment.findMany({
    where: { startsAt: { gte: range.from, lte: range.to } },
    select: {
      patientId: true,
      startsAt: true,
      status: true,
      checkInMethod: true,
    },
  });

  const scheduled = appointments.length;
  const confirmedList = appointments.filter((a) =>
    CONFIRMED_STATUSES.includes(a.status as AppointmentStatus),
  );
  const cancelledList = appointments.filter((a) => a.status === "CANCELLED");

  // Pacientes activos: atendidos o agendados en el periodo y con tratamiento
  // en curso (al menos una cita futura todavía viva).
  const periodPatients = new Set(
    appointments
      .filter((a) => a.status !== "CANCELLED")
      .map((a) => a.patientId),
  );
  const ongoing = await prisma.appointment.findMany({
    where: {
      startsAt: { gte: now },
      status: {
        in: ["PENDING_CONFIRMATION", "CONFIRMED", "CHECKED_IN", "IN_CONSULTATION"],
      },
    },
    select: { patientId: true },
    distinct: ["patientId"],
  });
  const activePatients = ongoing.filter((p) =>
    periodPatients.has(p.patientId),
  ).length;

  const groups = range.buckets.map((b) => b.label);
  const confirmedSeries = range.buckets.map(
    (bucket) =>
      confirmedList.filter(
        (a) => a.startsAt >= bucket.from && a.startsAt <= bucket.to,
      ).length,
  );
  const cancelledSeries = range.buckets.map(
    (bucket) =>
      cancelledList.filter(
        (a) => a.startsAt >= bucket.from && a.startsAt <= bucket.to,
      ).length,
  );

  return {
    range,
    activePatients,
    scheduled,
    confirmed: confirmedList.length,
    confirmedByQr: confirmedList.filter((a) => a.checkInMethod === "QR").length,
    cancelled: cancelledList.length,
    cancelRate: scheduled > 0 ? (cancelledList.length / scheduled) * 100 : 0,
    chart: { groups, confirmed: confirmedSeries, cancelled: cancelledSeries },
  };
}

export type ActivityItem = {
  id: string;
  at: string;
  label: string;
  detail: string;
  tone: "green" | "navy" | "red" | "blue" | "orange";
};

/**
 * Actividad reciente de operación (spec §9.1). Nunca incluye datos clínicos:
 * solo llegadas, cobros, cancelaciones, respuestas de farmacia y publicación
 * de resultados (el nombre del estudio no se muestra).
 */
export async function getActivityFeed(limit = 12): Promise<ActivityItem[]> {
  const since = new Date(Date.now() - 3 * 86_400_000);

  const [arrivals, payments, cancellations, quotes, labs] = await Promise.all([
    prisma.appointment.findMany({
      where: { checkInAt: { gte: since } },
      orderBy: { checkInAt: "desc" },
      take: limit,
      select: {
        id: true,
        checkInAt: true,
        checkInMethod: true,
        service: { select: { name: true } },
        patient: { select: { user: { select: { name: true } } } },
      },
    }),
    prisma.payment.findMany({
      where: { status: "PAID", paidAt: { gte: since } },
      orderBy: { paidAt: "desc" },
      take: limit,
      select: {
        id: true,
        paidAt: true,
        amount: true,
        method: true,
        appointment: {
          select: {
            service: { select: { name: true } },
            patient: { select: { user: { select: { name: true } } } },
          },
        },
      },
    }),
    prisma.appointment.findMany({
      where: { cancelledAt: { gte: since } },
      orderBy: { cancelledAt: "desc" },
      take: limit,
      select: {
        id: true,
        cancelledAt: true,
        startsAt: true,
        service: { select: { name: true } },
      },
    }),
    prisma.specialRequest.findMany({
      where: { quotedAt: { gte: since } },
      orderBy: { quotedAt: "desc" },
      take: 5,
      select: { id: true, quotedAt: true, quotePrice: true },
    }),
    prisma.labStudy.findMany({
      where: { validatedAt: { gte: since } },
      orderBy: { validatedAt: "desc" },
      take: 5,
      select: { id: true, validatedAt: true },
    }),
  ]);

  const items: ActivityItem[] = [];

  for (const a of arrivals) {
    if (!a.checkInAt) continue;
    items.push({
      id: `in-${a.id}`,
      at: a.checkInAt.toISOString(),
      label: a.checkInMethod === "QR" ? "Llegada por QR" : "Llegada por mostrador",
      detail: `${a.patient.user.name} · ${a.service.name}`,
      tone: "green",
    });
  }

  for (const p of payments) {
    if (!p.paidAt) continue;
    const online = p.method === "CARD_ONLINE";
    items.push({
      id: `pay-${p.id}`,
      at: p.paidAt.toISOString(),
      label: online ? "Cita pagada en línea" : "Pago en recepción",
      detail: `${p.appointment?.patient.user.name ?? "Mostrador"} · ${currency(p.amount)}`,
      tone: online ? "blue" : "navy",
    });
  }

  for (const c of cancellations) {
    if (!c.cancelledAt) continue;
    items.push({
      id: `can-${c.id}`,
      at: c.cancelledAt.toISOString(),
      label: "Cita cancelada",
      detail: `${c.service.name} · ${shortDate(c.startsAt)} ${time(c.startsAt)}`,
      tone: "red",
    });
  }

  for (const q of quotes) {
    if (!q.quotedAt) continue;
    items.push({
      id: `quo-${q.id}`,
      at: q.quotedAt.toISOString(),
      label: "Farmacia respondió una solicitud especial",
      detail: q.quotePrice ? `Cotización por ${currency(q.quotePrice)}` : "Cotización enviada",
      tone: "orange",
    });
  }

  for (const l of labs) {
    if (!l.validatedAt) continue;
    items.push({
      id: `lab-${l.id}`,
      at: l.validatedAt.toISOString(),
      label: "Resultado de laboratorio publicado",
      detail: "Disponible para el paciente en su app",
      tone: "green",
    });
  }

  return items
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

function currency(amount: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

// ----------------------------------------------------------------- Finanzas

export const MOVEMENT_METHODS = [
  "todos",
  "CARD_ONLINE",
  "CASH",
  "TERMINAL",
  "CREDIT",
] as const;
export type MovementMethod = (typeof MOVEMENT_METHODS)[number];

export const MOVEMENT_STATES = [
  "todos",
  "RECONCILED",
  "COLLECTED",
  "TO_RECONCILE",
  "PENDIENTE",
] as const;
export type MovementState = (typeof MOVEMENT_STATES)[number];

export const MOVEMENT_STATE_LABEL: Record<MovementState, string> = {
  todos: "Todos",
  RECONCILED: RECONCILIATION_LABEL.RECONCILED,
  COLLECTED: RECONCILIATION_LABEL.COLLECTED,
  TO_RECONCILE: RECONCILIATION_LABEL.TO_RECONCILE,
  PENDIENTE: "Pendiente de cobro",
};

export type MovementRow = {
  id: string;
  at: string;
  timeLabel: string;
  dateLabel: string;
  patientName: string;
  patientFolio: string;
  serviceName: string;
  method: PaymentMethodKind;
  methodLabel: string;
  amount: number;
  paid: boolean;
  state: MovementState;
  stateLabel: string;
  appointmentId: string | null;
  cashierName: string | null;
};

export type FinanceFilters = {
  method: MovementMethod;
  state: MovementState;
  page: number;
};

export const MOVEMENTS_PER_PAGE = 12;

export function parseFinanceFilters(params: {
  metodo?: string;
  estado?: string;
  pagina?: string;
}): FinanceFilters {
  const method = MOVEMENT_METHODS.includes(params.metodo as MovementMethod)
    ? (params.metodo as MovementMethod)
    : "todos";
  const state = MOVEMENT_STATES.includes(params.estado as MovementState)
    ? (params.estado as MovementState)
    : "todos";
  const page = Math.max(1, Number(params.pagina ?? 1) || 1);
  return { method, state, page };
}

/** Todos los movimientos del periodo, ya filtrados (sin paginar). */
export async function loadMovements(
  range: PeriodRange,
  filters: Pick<FinanceFilters, "method" | "state">,
): Promise<MovementRow[]> {
  const payments = await prisma.payment.findMany({
    where: {
      OR: [
        { paidAt: { gte: range.from, lte: range.to } },
        {
          status: "PENDING",
          appointment: { startsAt: { gte: range.from, lte: range.to } },
        },
      ],
    },
    orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      amount: true,
      method: true,
      status: true,
      reconciliationStatus: true,
      paidAt: true,
      createdAt: true,
      appointmentId: true,
      cashier: { select: { name: true } },
      appointment: {
        select: {
          startsAt: true,
          service: { select: { name: true } },
          patient: {
            select: { folio: true, user: { select: { name: true } } },
          },
        },
      },
    },
  });

  const rows: MovementRow[] = payments.map((p) => {
    const at = p.paidAt ?? p.appointment?.startsAt ?? p.createdAt;
    const paid = p.status === "PAID";
    const state: MovementState = paid
      ? (p.reconciliationStatus as MovementState)
      : "PENDIENTE";
    return {
      id: p.id,
      at: at.toISOString(),
      timeLabel: time(at),
      dateLabel: shortDate(at),
      patientName: p.appointment?.patient.user.name ?? "Mostrador",
      patientFolio: p.appointment?.patient.folio ?? "—",
      serviceName: p.appointment?.service.name ?? "Farmacia",
      method: p.method as PaymentMethodKind,
      methodLabel: PAYMENT_METHOD_LABEL[p.method as PaymentMethodKind] ?? p.method,
      amount: p.amount,
      paid,
      state,
      stateLabel: MOVEMENT_STATE_LABEL[state] ?? state,
      appointmentId: p.appointmentId,
      cashierName: p.cashier?.name ?? null,
    };
  });

  return rows.filter((row) => {
    if (filters.method !== "todos" && row.method !== filters.method) return false;
    if (filters.state !== "todos" && row.state !== filters.state) return false;
    return true;
  });
}

export type FinanceSummary = {
  range: PeriodRange;
  online: { amount: number; count: number };
  desk: {
    amount: number;
    count: number;
    cash: { amount: number; count: number };
    terminal: { amount: number; count: number };
  };
  pending: { amount: number; count: number };
  credits: { amount: number; count: number };
  toReconcile: number;
  rows: MovementRow[];
  total: number;
  page: number;
  pageCount: number;
};

export async function getFinanceSummary(
  period: Period,
  filters: FinanceFilters,
  now = new Date(),
): Promise<FinanceSummary> {
  const range = periodRange(period, now);

  // Las tarjetas siempre reflejan el periodo completo, no los filtros de tabla.
  const all = await loadMovements(range, { method: "todos", state: "todos" });
  const filtered = await loadMovements(range, filters);

  const sum = (rows: MovementRow[]) => rows.reduce((t, r) => t + r.amount, 0);

  const onlineRows = all.filter((r) => r.paid && r.method === "CARD_ONLINE");
  const cashRows = all.filter((r) => r.paid && r.method === "CASH");
  const terminalRows = all.filter((r) => r.paid && r.method === "TERMINAL");
  const pendingRows = all.filter((r) => !r.paid);
  const creditRows = all.filter((r) => r.paid && r.method === "CREDIT");

  const pageCount = Math.max(1, Math.ceil(filtered.length / MOVEMENTS_PER_PAGE));
  const page = Math.min(filters.page, pageCount);
  const rows = filtered.slice(
    (page - 1) * MOVEMENTS_PER_PAGE,
    page * MOVEMENTS_PER_PAGE,
  );

  return {
    range,
    online: { amount: sum(onlineRows), count: onlineRows.length },
    desk: {
      amount: sum(cashRows) + sum(terminalRows),
      count: cashRows.length + terminalRows.length,
      cash: { amount: sum(cashRows), count: cashRows.length },
      terminal: { amount: sum(terminalRows), count: terminalRows.length },
    },
    pending: { amount: sum(pendingRows), count: pendingRows.length },
    credits: { amount: sum(creditRows), count: creditRows.length },
    toReconcile: all.filter((r) => r.state === "TO_RECONCILE").length,
    rows,
    total: filtered.length,
    page,
    pageCount,
  };
}

export type CreditRow = {
  id: string;
  patientName: string;
  patientFolio: string;
  amount: number;
  reason: string;
  createdAtLabel: string;
  usedAtLabel: string | null;
};

export type RefundRow = {
  id: string;
  patientName: string;
  serviceName: string;
  amount: number;
  atLabel: string;
};

export async function getCreditsAndRefunds(): Promise<{
  credits: CreditRow[];
  openTotal: number;
  refunds: RefundRow[];
}> {
  const [credits, refunds] = await Promise.all([
    prisma.patientCredit.findMany({
      orderBy: [{ usedAt: "asc" }, { createdAt: "desc" }],
      take: 20,
      select: {
        id: true,
        amount: true,
        reason: true,
        createdAt: true,
        usedAt: true,
        patient: { select: { folio: true, user: { select: { name: true } } } },
      },
    }),
    prisma.payment.findMany({
      where: { status: "REFUNDED" },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        amount: true,
        createdAt: true,
        appointment: {
          select: {
            service: { select: { name: true } },
            patient: { select: { user: { select: { name: true } } } },
          },
        },
      },
    }),
  ]);

  return {
    credits: credits.map((c) => ({
      id: c.id,
      patientName: c.patient.user.name,
      patientFolio: c.patient.folio,
      amount: c.amount,
      reason: c.reason ?? "Saldo a favor",
      createdAtLabel: shortDate(c.createdAt),
      usedAtLabel: c.usedAt ? shortDate(c.usedAt) : null,
    })),
    openTotal: credits
      .filter((c) => !c.usedAt)
      .reduce((total, c) => total + c.amount, 0),
    refunds: refunds.map((r) => ({
      id: r.id,
      patientName: r.appointment?.patient.user.name ?? "—",
      serviceName: r.appointment?.service.name ?? "—",
      amount: r.amount,
      atLabel: shortDate(r.createdAt),
    })),
  };
}

// -------------------------------------------------------------- Recepción

export type ArrivalRow = {
  id: string;
  folio: string;
  timeLabel: string;
  startsAt: string;
  patientName: string;
  patientFolio: string;
  patientInitials: string;
  avatarColor: string;
  serviceId: string;
  serviceName: string;
  specialty: Specialty;
  professionalId: string;
  professionalName: string;
  roomName: string | null;
  status: AppointmentStatus;
  statusLabel: string;
  checkInMethod: string | null;
  amountDue: number;
  paid: boolean;
  paymentMode: string;
  hasReceipt: boolean;
  /** Admite registro de llegada (spec §6.1). */
  canCheckIn: boolean;
  /** Admite reagendar o cancelar. */
  canChange: boolean;
};

export async function getTodayArrivals(now = new Date()): Promise<ArrivalRow[]> {
  const appointments = await prisma.appointment.findMany({
    where: { startsAt: { gte: startOfDay(now), lte: endOfDay(now) } },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      folio: true,
      startsAt: true,
      status: true,
      checkInMethod: true,
      paymentMode: true,
      serviceId: true,
      professionalId: true,
      room: { select: { name: true } },
      service: { select: { name: true, specialty: true } },
      professional: {
        select: { title: true, user: { select: { name: true } } },
      },
      patient: {
        select: {
          folio: true,
          user: { select: { name: true, initials: true, avatarColor: true } },
        },
      },
      payments: { select: { amount: true, status: true } },
    },
  });

  return appointments.map((a) => {
    const amountDue = a.payments
      .filter((p) => p.status === "PENDING")
      .reduce((total, p) => total + p.amount, 0);
    const status = a.status as AppointmentStatus;
    // Misma ventana que `checkInByFolio`: de 4 h antes a 8 h después.
    const withinWindow =
      a.startsAt.getTime() >= now.getTime() - 4 * 3_600_000 &&
      a.startsAt.getTime() <= now.getTime() + 8 * 3_600_000;
    return {
      id: a.id,
      folio: a.folio,
      timeLabel: time(a.startsAt),
      startsAt: a.startsAt.toISOString(),
      patientName: a.patient.user.name,
      patientFolio: a.patient.folio,
      patientInitials: a.patient.user.initials,
      avatarColor: a.patient.user.avatarColor,
      serviceId: a.serviceId,
      serviceName: a.service.name,
      specialty: a.service.specialty as Specialty,
      professionalId: a.professionalId,
      professionalName: `${a.professional.title} ${a.professional.user.name}`,
      roomName: a.room?.name ?? null,
      status,
      statusLabel: APPOINTMENT_STATUS_LABEL[status],
      checkInMethod: a.checkInMethod,
      amountDue,
      paid: a.payments.some((p) => p.status === "PAID"),
      paymentMode: a.paymentMode,
      hasReceipt: a.payments.some((p) => p.status === "PAID"),
      canCheckIn:
        (status === "PENDING_CONFIRMATION" || status === "CONFIRMED") &&
        withinWindow,
      canChange: status === "PENDING_CONFIRMATION" || status === "CONFIRMED",
    };
  });
}

/** Búsqueda de pacientes para agendar desde el mostrador (spec §9.5). */
export type PatientOption = {
  id: string;
  name: string;
  folio: string;
  initials: string;
  avatarColor: string;
};

export async function searchPatients(query: string): Promise<PatientOption[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const patients = await prisma.patient.findMany({
    where: {
      OR: [
        { folio: { contains: q } },
        { user: { name: { contains: q } } },
        { user: { email: { contains: q } } },
      ],
    },
    orderBy: { user: { name: "asc" } },
    take: 8,
    select: {
      id: true,
      folio: true,
      user: { select: { name: true, initials: true, avatarColor: true } },
    },
  });

  return patients.map((p) => ({
    id: p.id,
    name: p.user.name,
    folio: p.folio,
    initials: p.user.initials,
    avatarColor: p.user.avatarColor,
  }));
}

export type DeskBookingOptions = {
  services: {
    id: string;
    name: string;
    specialty: Specialty;
    specialtyLabel: string;
    priceMXN: number;
    durationMin: number;
    roomKind: RoomKind;
  }[];
  professionals: {
    id: string;
    name: string;
    title: string;
    specialty: Specialty;
    subspecialty: string | null;
  }[];
};

export async function getDeskBookingOptions(): Promise<DeskBookingOptions> {
  const [services, professionals] = await Promise.all([
    prisma.service.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        specialty: true,
        priceMXN: true,
        durationMin: true,
        roomKind: true,
      },
    }),
    prisma.professional.findMany({
      orderBy: { user: { name: "asc" } },
      select: {
        id: true,
        specialty: true,
        subspecialty: true,
        title: true,
        user: { select: { name: true } },
      },
    }),
  ]);

  return {
    services: services.map((s) => ({
      id: s.id,
      name: s.name,
      specialty: s.specialty as Specialty,
      specialtyLabel: SPECIALTY_LABEL[s.specialty as Specialty],
      priceMXN: s.priceMXN,
      durationMin: s.durationMin,
      roomKind: s.roomKind as RoomKind,
    })),
    professionals: professionals.map((p) => ({
      id: p.id,
      name: p.user.name,
      title: p.title,
      specialty: p.specialty as Specialty,
      subspecialty: p.subspecialty,
    })),
  };
}

// ------------------------------------------------------------ Consultorios

export type RoomState = "OCCUPIED" | "SOON" | "AVAILABLE" | "MAINTENANCE";

export const ROOM_STATE_LABEL: Record<RoomState, string> = {
  OCCUPIED: "Ocupado",
  SOON: "Próxima cita en 15 min",
  AVAILABLE: "Disponible",
  MAINTENANCE: "Limpieza/mantenimiento",
};

export type RoomCell = {
  id: string;
  code: string;
  name: string;
  kind: RoomKind;
  kindLabel: string;
  state: RoomState;
  stateLabel: string;
  occupantName: string | null;
  professionalName: string | null;
  untilLabel: string | null;
  nextAtLabel: string | null;
};

export type RoomAgendaItem = {
  id: string;
  timeLabel: string;
  endLabel: string;
  patientName: string;
  professionalName: string;
  serviceName: string;
  status: AppointmentStatus;
  statusLabel: string;
};

export type RoomsMap = {
  dateKey: string;
  dateLabel: string;
  minute: number;
  timeLabel: string;
  isToday: boolean;
  nowMinute: number | null;
  rooms: RoomCell[];
  counts: Record<RoomState, number>;
  selected: {
    room: RoomCell;
    agenda: RoomAgendaItem[];
  } | null;
};

/** Medianoche de la clínica para una clave YYYY-MM-DD. */
export function dateFromKey(key: string | undefined, now = new Date()): Date {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return startOfDay(now);
  const [year, month, day] = key.split("-").map(Number);
  return clinicWallTime(year, month, day, 0, 0);
}

export async function getRoomsMap(input: {
  dateKey?: string;
  minute?: number;
  roomId?: string;
  branchId?: string | null;
  now?: Date;
}): Promise<RoomsMap> {
  const now = input.now ?? new Date();
  const day = dateFromKey(input.dateKey, now);
  const isToday = dayKey(day) === dayKey(now);
  const nowMinute = isToday ? minutesInDay(now) : null;
  const minute =
    input.minute ?? (isToday ? Math.floor(minutesInDay(now) / 15) * 15 : 10 * 60);
  const instant = new Date(day.getTime() + minute * 60_000);

  const rooms = await prisma.room.findMany({
    where: input.branchId ? { branchId: input.branchId } : {},
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      kind: true,
      manualStatus: true,
      appointments: {
        where: {
          startsAt: { gte: day, lt: new Date(day.getTime() + 86_400_000) },
          status: { in: BUSY_STATUSES },
        },
        orderBy: { startsAt: "asc" },
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          status: true,
          service: { select: { name: true } },
          patient: { select: { user: { select: { name: true } } } },
          professional: {
            select: { title: true, user: { select: { name: true } } },
          },
        },
      },
    },
  });

  const counts: Record<RoomState, number> = {
    OCCUPIED: 0,
    SOON: 0,
    AVAILABLE: 0,
    MAINTENANCE: 0,
  };

  const cells: RoomCell[] = rooms.map((room) => {
    const current = room.appointments.find(
      (a) => a.startsAt <= instant && a.endsAt > instant,
    );
    const next = room.appointments.find((a) => a.startsAt > instant);
    const soon =
      next && next.startsAt.getTime() - instant.getTime() <= 15 * 60_000;

    let state: RoomState = "AVAILABLE";
    if (room.manualStatus === "MAINTENANCE") state = "MAINTENANCE";
    else if (current) state = "OCCUPIED";
    else if (soon) state = "SOON";

    counts[state]++;

    const occupant = current ?? (soon ? next : null);

    return {
      id: room.id,
      code: room.code,
      name: room.name,
      kind: room.kind as RoomKind,
      kindLabel: ROOM_KIND_LABEL[room.kind as RoomKind] ?? room.kind,
      state,
      stateLabel: ROOM_STATE_LABEL[state],
      occupantName:
        state === "MAINTENANCE" ? null : (occupant?.patient.user.name ?? null),
      professionalName:
        state === "MAINTENANCE"
          ? null
          : occupant
            ? `${occupant.professional.title} ${occupant.professional.user.name}`
            : null,
      untilLabel: current ? time(current.endsAt) : null,
      nextAtLabel: next ? time(next.startsAt) : null,
    };
  });

  const selectedRoom = input.roomId
    ? rooms.find((r) => r.id === input.roomId)
    : undefined;
  const selectedCell = selectedRoom
    ? cells.find((c) => c.id === selectedRoom.id)!
    : null;

  return {
    dateKey: dayKey(day),
    dateLabel: `${weekdayShort(day)} ${clinicDateParts(day).day} de ${MONTHS[clinicDateParts(day).month - 1]}`,
    minute,
    timeLabel: toHHMM(minute),
    isToday,
    nowMinute,
    rooms: cells,
    counts,
    selected:
      selectedRoom && selectedCell
        ? {
            room: selectedCell,
            agenda: selectedRoom.appointments.map((a) => ({
              id: a.id,
              timeLabel: time(a.startsAt),
              endLabel: time(a.endsAt),
              patientName: a.patient.user.name,
              professionalName: `${a.professional.title} ${a.professional.user.name}`,
              serviceName: a.service.name,
              status: a.status as AppointmentStatus,
              statusLabel: APPOINTMENT_STATUS_LABEL[a.status as AppointmentStatus],
            })),
          }
        : null,
  };
}

export type ProfessionalAvailabilityRow = {
  id: string;
  name: string;
  title: string;
  specialtyLabel: string;
  subspecialty: string | null;
  state: "AVAILABLE" | "IN_CONSULT" | "OFF_SHIFT";
  stateLabel: string;
  nextFreeLabel: string;
  occupancyPct: number;
};

const PRO_STATE_LABEL: Record<
  ProfessionalAvailabilityRow["state"],
  string
> = {
  AVAILABLE: "Disponible",
  IN_CONSULT: "En consulta",
  OFF_SHIFT: "Fuera de turno",
};

export async function getProfessionalAvailability(input: {
  dateKey?: string;
  minute?: number;
  branchId?: string | null;
  now?: Date;
}): Promise<ProfessionalAvailabilityRow[]> {
  const now = input.now ?? new Date();
  const day = dateFromKey(input.dateKey, now);
  const isToday = dayKey(day) === dayKey(now);
  const minute =
    input.minute ?? (isToday ? Math.floor(minutesInDay(now) / 15) * 15 : 10 * 60);
  const instant = new Date(day.getTime() + minute * 60_000);
  const weekday = weekdayInTz(day);

  const professionals = await prisma.professional.findMany({
    orderBy: { user: { name: "asc" } },
    select: {
      id: true,
      title: true,
      specialty: true,
      subspecialty: true,
      user: { select: { name: true } },
      scheduleBlocks: {
        where: { weekday },
        select: { startMin: true, endMin: true },
      },
      appointments: {
        where: {
          startsAt: { gte: day, lt: new Date(day.getTime() + 86_400_000) },
          status: { in: BUSY_STATUSES },
        },
        orderBy: { startsAt: "asc" },
        select: {
          startsAt: true,
          endsAt: true,
          room: { select: { code: true } },
        },
      },
    },
  });

  // Espacios libres por tipo, para sugerir el próximo espacio disponible.
  const rooms = await prisma.room.findMany({
    where: {
      manualStatus: "AVAILABLE",
      ...(input.branchId ? { branchId: input.branchId } : {}),
    },
    select: {
      id: true,
      code: true,
      kind: true,
      appointments: {
        where: {
          startsAt: { gte: day, lt: new Date(day.getTime() + 86_400_000) },
          status: { in: BUSY_STATUSES },
        },
        select: { startsAt: true, endsAt: true },
      },
    },
  });

  const roomKindBySpecialty: Record<Specialty, RoomKind> = {
    FISIO: "FISIOTERAPIA",
    NUTRI: "NUTRICION",
    PSICO: "PSICOLOGIA",
    MEDICINA: "MEDICINA",
    ESPECIALIDADES: "ESPECIALIDADES",
    LABORATORIO: "LABORATORIO",
  };

  return professionals.map((pro) => {
    const shiftMinutes = pro.scheduleBlocks.reduce(
      (total, block) => total + (block.endMin - block.startMin),
      0,
    );
    const busyMinutes = pro.appointments.reduce(
      (total, a) => total + (a.endsAt.getTime() - a.startsAt.getTime()) / 60_000,
      0,
    );
    const inShift = pro.scheduleBlocks.some(
      (block) => minute >= block.startMin && minute < block.endMin,
    );
    const current = pro.appointments.find(
      (a) => a.startsAt <= instant && a.endsAt > instant,
    );

    const state: ProfessionalAvailabilityRow["state"] = current
      ? "IN_CONSULT"
      : inShift
        ? "AVAILABLE"
        : "OFF_SHIFT";

    // Próximo espacio libre del tipo que le corresponde al profesional.
    const kind = roomKindBySpecialty[pro.specialty as Specialty];
    const fromMinute = current ? minutesInDay(current.endsAt) : minute;
    let nextFreeLabel = "Sin turno hoy";
    const block = pro.scheduleBlocks.find((b) => fromMinute < b.endMin);
    if (block) {
      const startMinute = Math.max(fromMinute, block.startMin);
      let found: string | null = null;
      for (let m = Math.ceil(startMinute / 30) * 30; m < block.endMin; m += 30) {
        const slotStart = new Date(day.getTime() + m * 60_000);
        const slotEnd = new Date(slotStart.getTime() + 30 * 60_000);
        const proBusy = pro.appointments.some(
          (a) => a.startsAt < slotEnd && slotStart < a.endsAt,
        );
        if (proBusy) continue;
        const room = rooms.find(
          (r) =>
            r.kind === kind &&
            !r.appointments.some(
              (a) => a.startsAt < slotEnd && slotStart < a.endsAt,
            ),
        );
        if (room) {
          found = `${room.code} · ${toHHMM(m)}`;
          break;
        }
      }
      nextFreeLabel = found ?? "Sin espacio libre hoy";
    }

    return {
      id: pro.id,
      name: pro.user.name,
      title: pro.title,
      specialtyLabel: SPECIALTY_SHORT[pro.specialty as Specialty],
      subspecialty: pro.subspecialty,
      state,
      stateLabel: PRO_STATE_LABEL[state],
      nextFreeLabel,
      occupancyPct:
        shiftMinutes > 0
          ? Math.min(100, Math.round((busyMinutes / shiftMinutes) * 100))
          : 0,
    };
  });
}

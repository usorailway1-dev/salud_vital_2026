import { longDate, money } from "@/lib/format";
import { Card, Notice } from "@/components/ui/primitives";
import { IconInfo } from "@/components/ui/icons";
import {
  AdminHeader,
  AdminSectionTitle,
  KpiCard,
} from "@/components/admin/page-header";
import { LiveIndicator } from "@/components/admin/live-indicator";
import { AdminLiveProvider } from "@/components/admin/live-provider";
import { CheckInStation } from "@/components/admin/recepcion/checkin-station";
import { ArrivalsList } from "@/components/admin/recepcion/arrivals-list";
import { DeskBookingButton } from "@/components/admin/recepcion/desk-booking";
import { NewPatientButton } from "@/components/patients/new-patient-dialog";
import { AppAccessList } from "@/components/admin/recepcion/app-access-list";
import {
  canAdmin,
  getDeskBookingOptions,
  getTodayArrivals,
  requireAdminArea,
} from "@/server/queries/admin";
import { listPatientsWithoutAppAccess } from "@/server/queries/pacientes";

export const dynamic = "force-dynamic";

/** Recepción (spec §9.5): lector QR, llegadas, cobros y agenda del mostrador. */
export default async function RecepcionPage() {
  const user = await requireAdminArea("recepcion");
  const canWrite = canAdmin(user, "admin:write", "recepcion");

  const [arrivals, options, sinAcceso] = await Promise.all([
    getTodayArrivals(),
    getDeskBookingOptions(),
    canWrite ? listPatientsWithoutAppAccess() : Promise.resolve([]),
  ]);

  const arrived = arrivals.filter(
    (row) =>
      row.status === "CHECKED_IN" ||
      row.status === "IN_CONSULTATION" ||
      row.status === "COMPLETED",
  ).length;
  const pendingArrival = arrivals.filter((row) => row.canCheckIn).length;
  const dueTotal = arrivals
    .filter((row) => row.status !== "CANCELLED")
    .reduce((total, row) => total + row.amountDue, 0);

  return (
    <AdminLiveProvider>
      <div className="space-y-6">
        <AdminHeader
          eyebrow="Panel administrativo"
          title="Recepción"
          description={longDate(new Date())}
          actions={
            <>
              <LiveIndicator />
              {canWrite && <NewPatientButton variant="secondary" />}
              {canWrite && <DeskBookingButton options={options} />}
            </>
          }
        />

        {!canWrite && (
          <Notice tone="info" icon={<IconInfo size={17} />}>
            Tienes acceso de solo lectura a recepción. El registro de llegadas y
            los cobros los realiza el personal de mostrador.
          </Notice>
        )}

        <section
          aria-label="Resumen del día en recepción"
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <KpiCard label="Citas de hoy" value={String(arrivals.length)} />
          <KpiCard
            label="Ya llegaron"
            value={String(arrived)}
            tone="green"
            hint="Check-in por QR o mostrador"
          />
          <KpiCard
            label="Por llegar"
            value={String(pendingArrival)}
            tone="blue"
            hint="Dentro de la ventana de check-in"
          />
          <KpiCard
            label="Por cobrar"
            value={money(dueTotal)}
            tone="orange"
            hint="Citas con pago en recepción"
          />
        </section>

        <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
          {canWrite ? (
            <CheckInStation />
          ) : (
            <Card className="p-5">
              <AdminSectionTitle
                title="Llegada del paciente"
                description="Solo el personal de recepción puede registrar llegadas."
              />
            </Card>
          )}

          <Card className="p-5">
            <AdminSectionTitle
              title="Llegadas de hoy"
              description="Registra la llegada, cobra la cita o gestiónala en nombre del paciente."
            />
            <div className="mt-4">
              <ArrivalsList rows={arrivals} canWrite={canWrite} />
            </div>
          </Card>
        </div>

        {sinAcceso.length > 0 && (
          <Card className="p-5">
            <AdminSectionTitle
              title="Expedientes sin acceso a la app"
              description="Se abrieron en mostrador sin correo. Captúraselo cuando vuelvan para que puedan ver sus citas y resultados."
            />
            <div className="mt-4">
              <AppAccessList rows={sinAcceso} />
            </div>
          </Card>
        )}
      </div>
    </AdminLiveProvider>
  );
}

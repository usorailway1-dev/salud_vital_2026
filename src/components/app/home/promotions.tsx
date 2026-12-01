import { getPromotionsForPatient } from "@/server/queries/home";
import { PromoCarousel } from "@/components/app/home/promo-carousel";

/** Carga las promociones vigentes del paciente y las entrega al carrusel. */
export async function Promotions({ patientId }: { patientId: string }) {
  const promotions = await getPromotionsForPatient(patientId);
  if (promotions.length === 0) return null;
  return <PromoCarousel promotions={promotions} />;
}

import type { ReactNode } from "react";
import { ChevronMotif } from "@/components/ui/primitives";

/**
 * El banner de una promoción (spec §7.1).
 *
 * Está suelto, fuera del carrusel, porque marketing lo necesita idéntico
 * dentro de su vista previa (spec §9.4): si el preview fuera una copia del
 * markup, el primer retoque al banner real lo dejaría mintiendo. Lo único que
 * cambia entre los dos usos es el botón —enlace de verdad en la app, texto
 * inerte en el preview—, así que entra como `ReactNode`.
 */

export type PromoLook = {
  title: string;
  subtitle: string;
  tag: string;
  bgColor: string;
  imageUrl: string | null;
};

export function PromoSlide({
  promo,
  cta,
}: {
  promo: PromoLook;
  cta: ReactNode;
}) {
  return (
    <>
      {promo.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={promo.imageUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
      )}
      <ChevronMotif className="absolute -right-6 -top-2 h-[170px] w-[130px] opacity-70" />

      <div className="relative flex h-full flex-col">
        <p className="sv-label text-sky">{promo.tag}</p>
        <h3 className="mt-1 max-w-[76%] font-display text-[17px] font-bold leading-tight">
          {promo.title}
        </h3>
        <p className="mt-1 max-w-[74%] text-[12px] leading-snug text-white/85">
          {promo.subtitle}
        </p>
        <div className="mt-auto">{cta}</div>
      </div>
    </>
  );
}

/** Las clases del marco: alto, radio y fondo del color elegido. */
export const PROMO_FRAME =
  "relative h-[158px] w-full overflow-hidden rounded-[20px] p-4 text-white";

/** El botón blanco del banner, con el color de la promoción como texto. */
export const PROMO_CTA =
  "inline-flex h-9 w-fit items-center rounded-full bg-white px-4 text-[12.5px] font-bold";

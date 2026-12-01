"use client";

import {
  PROMO_CTA,
  PROMO_FRAME,
  PromoSlide,
  type PromoLook,
} from "@/components/app/home/promo-slide";
import { cn } from "@/lib/cn";

/**
 * Vista previa en vivo dentro de un marco de teléfono (spec §9.4).
 *
 * El banner no se reconstruye aquí: es el mismo `PromoSlide` que pinta el
 * carrusel del paciente, con el botón convertido en texto inerte. Lo que se
 * ve al escribir es, literalmente, lo que verá el paciente.
 *
 * El ancho tampoco es decorativo. El marco mide por dentro **390 px** —un
 * teléfono de verdad— y deja el mismo `px-5` que el Inicio del paciente, así
 * que el banner recibe los 350 px exactos que recibirá en el celular. Con un
 * marco más estrecho el texto cortaría antes y el botón se saldría de los
 * 158 px de alto: la previa daría una falsa alarma y marketing acabaría
 * recortando textos que en realidad caben.
 */
export function PhonePreview({
  promo,
  ctaText,
}: {
  promo: PromoLook;
  ctaText: string;
}) {
  return (
    <div className="flex flex-col items-center">
      <div className="w-[410px] rounded-[38px] border-[10px] border-navy bg-white p-0 shadow-[0_18px_40px_rgba(14,59,82,0.18)]">
        {/* Muesca y barra de estado: dan la escala real del banner. */}
        <div className="relative flex h-7 items-center justify-center rounded-t-[28px] bg-white">
          <span className="h-1.5 w-16 rounded-full bg-line-2" />
        </div>

        <div className="px-5 pb-6">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-muted">Buenos días</p>
              <p className="font-display text-[15px] font-bold text-navy">
                Mariana
              </p>
            </div>
            <span className="h-8 w-8 rounded-full bg-bg-2" />
          </div>

          <div
            className={cn(PROMO_FRAME)}
            style={{ background: promo.bgColor }}
            aria-label="Vista previa del banner"
          >
            <PromoSlide
              promo={promo}
              cta={
                <span className={PROMO_CTA} style={{ color: promo.bgColor }}>
                  {ctaText || "Botón"}
                </span>
              }
            />
          </div>

          {/* Lo que va debajo del banner en Inicio, en gris: sirve de escala. */}
          <div className="mt-3 space-y-2" aria-hidden="true">
            <div className="h-12 rounded-[14px] bg-bg-2" />
            <div className="h-20 rounded-[14px] bg-bg-2" />
          </div>
        </div>
      </div>

      <p className="mt-3 max-w-[340px] text-center text-[12px] text-muted">
        Así se verá en el Inicio del paciente. Es el mismo banner que usa la
        app, no una maqueta.
      </p>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import {
  PROMO_CTA,
  PROMO_FRAME,
  PromoSlide,
} from "@/components/app/home/promo-slide";
import type { PromotionCard } from "@/server/queries/home";
import {
  trackPromotionClick,
  trackPromotionView,
} from "@/server/actions/promotions-track";

/**
 * Carrusel de promociones (spec §7.1): 158 px de alto, radio 20, rotación
 * automática cada 6 s, deslizable y pausable. La rotación se apoya en el
 * desplazamiento nativo con `scroll-snap` para que el gesto táctil se sienta
 * igual que en el prototipo.
 */

const ROTATION_MS = 6000;
const RESUME_MS = 10_000;

export function PromoCarousel({ promotions }: { promotions: PromotionCard[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const viewed = useRef(new Set<string>());
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Una impresión por promoción y visita.
  useEffect(() => {
    const promo = promotions[index];
    if (!promo || viewed.current.has(promo.id)) return;
    viewed.current.add(promo.id);
    void trackPromotionView(promo.id);
  }, [index, promotions]);

  /** Distancia entre dos diapositivas (ancho + separación). */
  const pitchOf = (track: HTMLElement): number => {
    const slides = track.children;
    if (slides.length < 2) return track.clientWidth || 1;
    return (
      (slides[1] as HTMLElement).offsetLeft -
      (slides[0] as HTMLElement).offsetLeft
    );
  };

  const scrollTo = useCallback((next: number) => {
    const track = trackRef.current;
    if (!track) return;
    const slide = track.children[next] as HTMLElement | undefined;
    const first = track.children[0] as HTMLElement | undefined;
    if (!slide || !first) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({
      left: slide.offsetLeft - first.offsetLeft,
      behavior: reduced ? "auto" : "smooth",
    });
  }, []);

  useEffect(() => {
    if (paused || promotions.length < 2) return;
    const id = setInterval(() => {
      setIndex((current) => {
        const next = (current + 1) % promotions.length;
        scrollTo(next);
        return next;
      });
    }, ROTATION_MS);
    return () => clearInterval(id);
  }, [paused, promotions.length, scrollTo]);

  /** Al interactuar pausamos; retomamos sola tras unos segundos. */
  const pauseForAWhile = useCallback(() => {
    setPaused(true);
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setPaused(false), RESUME_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    };
  }, []);

  const onScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const pitch = pitchOf(track);
    if (pitch <= 0) return;
    const next = Math.min(
      promotions.length - 1,
      Math.max(0, Math.round(track.scrollLeft / pitch)),
    );
    if (next !== index) setIndex(next);
  };

  if (promotions.length === 0) return null;

  return (
    <section aria-label="Promociones" aria-roledescription="carrusel">
      <div
        ref={trackRef}
        onScroll={onScroll}
        onPointerDown={pauseForAWhile}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={pauseForAWhile}
        className="sv-scroll-x flex snap-x snap-mandatory scroll-px-5 gap-3 px-5"
      >
        {promotions.map((promo, i) => (
          <article
            key={promo.id}
            aria-roledescription="diapositiva"
            aria-label={`${i + 1} de ${promotions.length}: ${promo.title}`}
            className={cn(PROMO_FRAME, "shrink-0 snap-start")}
            style={{ background: promo.bgColor }}
          >
            <PromoSlide
              promo={promo}
              cta={
                <Link
                  href={promo.ctaTarget}
                  onClick={() => void trackPromotionClick(promo.id)}
                  className={cn("sv-press", PROMO_CTA)}
                  style={{ color: promo.bgColor }}
                >
                  {promo.ctaText}
                </Link>
              }
            />
          </article>
        ))}
      </div>

      {promotions.length > 1 && (
        <div className="mt-2.5 flex justify-center gap-1.5">
          {promotions.map((promo, i) => (
            <button
              key={promo.id}
              type="button"
              aria-label={`Ir a la promoción ${i + 1}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => {
                pauseForAWhile();
                setIndex(i);
                scrollTo(i);
              }}
              className="flex h-5 items-center px-0.5"
            >
              <span
                className={cn(
                  "block h-1.5 rounded-full transition-all duration-300",
                  i === index ? "w-[22px] bg-navy" : "w-1.5 bg-line-2",
                )}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

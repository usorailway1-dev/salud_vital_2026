import { Card, CardTitle, Notice } from "@/components/ui/primitives";
import { IconInfo, IconSparkle } from "@/components/ui/icons";

/**
 * Pestaña específica de un área cuyo editor llega en la Fase 2 (spec §16).
 * Nunca una pantalla vacía: se explica qué incluirá y qué sí funciona ya.
 */
export function TabPhaseTwo({
  title,
  description,
  upcoming,
}: {
  title: string;
  description: string;
  upcoming: string[];
}) {
  return (
    <div className="space-y-4">
      <Notice
        tone="info"
        title="Este editor llega en la siguiente fase"
        icon={<IconInfo size={17} />}
      >
        {description} Mientras tanto, la historia clínica, las notas de
        evolución firmadas, los documentos y las indicaciones de esta área
        funcionan con normalidad.
      </Notice>

      <Card className="p-4">
        <CardTitle>
          <span className="inline-flex items-center gap-2">
            <IconSparkle size={17} className="text-blue" />
            {title}
          </span>
        </CardTitle>
        <ul className="mt-3 space-y-2" role="list">
          {upcoming.map((item) => (
            <li
              key={item}
              className="flex gap-2.5 text-[13px] leading-relaxed text-ink-2"
            >
              <span
                className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-sky"
                aria-hidden="true"
              />
              {item}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

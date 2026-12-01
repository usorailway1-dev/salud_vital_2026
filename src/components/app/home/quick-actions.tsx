import Link from "next/link";
import {
  IconApple,
  IconBrain,
  IconDumbbell,
  IconFile,
} from "@/components/ui/icons";

/** Accesos rápidos de Inicio (spec §7.1). "Recetas" lleva a Medicina. */
const ACTIONS = [
  {
    href: "/app/salud/fisioterapia",
    label: "Fisioterapia",
    Icon: IconDumbbell,
    className: "bg-ice text-blue",
  },
  {
    href: "/app/salud/nutricion",
    label: "Nutrición",
    Icon: IconApple,
    className: "bg-green-bg text-green",
  },
  {
    href: "/app/salud/psicologia",
    label: "Psicología",
    Icon: IconBrain,
    className: "bg-orange-bg text-orange",
  },
  {
    href: "/app/salud/medicina",
    label: "Recetas",
    Icon: IconFile,
    className: "bg-ice text-blue",
  },
];

export function QuickActions() {
  return (
    <nav className="px-5" aria-label="Accesos rápidos">
      <ul className="grid grid-cols-4 gap-2.5">
        {ACTIONS.map(({ href, label, Icon, className }) => (
          <li key={href}>
            <Link
              href={href}
              className="sv-card sv-press flex h-full flex-col items-center gap-2 px-1 py-3"
            >
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full ${className}`}
              >
                <Icon size={20} />
              </span>
              <span className="text-center text-[11px] font-semibold leading-tight text-navy">
                {label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

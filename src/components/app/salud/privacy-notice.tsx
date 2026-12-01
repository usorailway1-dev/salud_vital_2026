"use client";

import { useState } from "react";

import { Card, CardTitle } from "@/components/ui/primitives";
import { IconCheck, IconChevronDown, IconDownload } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/**
 * Aviso de privacidad: lectura en pantalla y descarga (spec §7.4, §13).
 *
 * El texto vive aquí para que la descarga sea exactamente lo que el paciente
 * lee; cuando exista el documento legal definitivo bastará con sustituirlo.
 */

const VERSION = "2026-01";

const SECTIONS: { heading: string; body: string[] }[] = [
  {
    heading: "1. Responsable del tratamiento",
    body: [
      "Salud Vital, Unidad de atención médica, con domicilio en Sucursal Centro, es responsable del tratamiento de tus datos personales.",
    ],
  },
  {
    heading: "2. Datos que tratamos",
    body: [
      "Datos de identificación y contacto: nombre, fecha de nacimiento, sexo, teléfono, correo electrónico, dirección y contacto de emergencia.",
      "Datos financieros: marca y últimos cuatro dígitos de tus tarjetas. Nunca almacenamos el número completo ni el código de seguridad.",
      "Datos personales sensibles: tu expediente clínico, diagnósticos, notas de evolución, recetas, estudios de laboratorio, fotografías clínicas y registros de seguimiento.",
    ],
  },
  {
    heading: "3. Para qué los usamos",
    body: [
      "Brindarte atención médica y dar seguimiento a tu tratamiento.",
      "Agendar, confirmar y cobrar tus citas, y emitir tus comprobantes.",
      "Enviarte recordatorios y avisos sobre tus citas, resultados y pedidos.",
      "Cumplir con las obligaciones de la NOM-004-SSA3-2012 (expediente clínico) y la NOM-024-SSA3-2012 (registros electrónicos para la salud).",
    ],
  },
  {
    heading: "4. Cómo separamos tu información por área",
    body: [
      "Cada área clínica guarda tu expediente por separado. Un profesional solo tiene acceso completo al expediente de su especialidad y únicamente de pacientes que atiende.",
      "Para que otra área vea parte de tu información se necesita una referencia interna que tú autorices: el acceso es de solo lectura, limitado a los elementos que apruebes y con una vigencia definida.",
      "Tus notas, actividades y registros de ánimo de Psicología nunca se incluyen en una referencia interna.",
      "El personal administrativo nunca ve contenido clínico: solo citas, pagos y ocupación.",
    ],
  },
  {
    heading: "5. Bitácoras de acceso",
    body: [
      "Cada consulta a tu información compartida queda registrada con quién la vio, qué vio y cuándo. Puedes revisar esa bitácora en esta misma pantalla.",
    ],
  },
  {
    heading: "6. Tus derechos ARCO",
    body: [
      "Puedes acceder, rectificar, cancelar u oponerte al tratamiento de tus datos personales, así como revocar tu consentimiento.",
      "Desde Perfil puedes exportar tus datos en formato JSON y solicitar la cancelación. Por obligación normativa el expediente clínico se conserva el tiempo que marca la ley, aunque restrinjamos su uso.",
      "Para cualquier solicitud escribe a privacidad@saludvital.mx. El responsable de datos personales responde en un plazo máximo de 20 días hábiles.",
    ],
  },
  {
    heading: "7. Cambios al aviso",
    body: [
      "Cualquier modificación a este aviso se te notificará dentro de la aplicación antes de que entre en vigor.",
    ],
  },
];

function plainText(): string {
  const lines = [
    "SALUD VITAL · UNIDAD DE ATENCIÓN MÉDICA",
    `AVISO DE PRIVACIDAD · VERSIÓN ${VERSION}`,
    "",
  ];
  for (const section of SECTIONS) {
    lines.push(section.heading.toUpperCase(), "");
    for (const paragraph of section.body) {
      lines.push(paragraph, "");
    }
  }
  lines.push(
    "Este documento es la versión vigente que aceptaste al registrarte en Salud Vital.",
  );
  return lines.join("\n");
}

export function PrivacyNotice() {
  const [open, setOpen] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const download = () => {
    const blob = new Blob([plainText()], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `aviso-de-privacidad-salud-vital-${VERSION}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setDownloaded(true);
  };

  return (
    <Card className="p-4">
      <CardTitle>Aviso de privacidad</CardTitle>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
        Versión {VERSION}. Explica qué datos tratamos, para qué y cómo
        mantenemos separada tu información entre áreas.
      </p>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="aviso-de-privacidad"
          className="sv-btn sv-btn-secondary h-11 min-h-11 flex-1 px-3 text-[13px]"
        >
          {open ? "Ocultar texto" : "Leer el aviso"}
          <IconChevronDown
            size={16}
            className={cn("transition-transform", open && "rotate-180")}
          />
        </button>
        <button
          type="button"
          onClick={download}
          aria-label="Descargar el aviso de privacidad"
          className="sv-btn sv-btn-secondary h-11 min-h-11 flex-1 px-3 text-[13px]"
        >
          {downloaded ? (
            <IconCheck size={16} strokeWidth={2.4} />
          ) : (
            <IconDownload size={16} />
          )}
          {downloaded ? "Descargado" : "Descargar"}
        </button>
      </div>

      {open && (
        <div
          id="aviso-de-privacidad"
          className="mt-3 space-y-3 border-t border-line pt-3"
        >
          {SECTIONS.map((section) => (
            <section key={section.heading}>
              <h3 className="text-[13px] font-bold text-navy">
                {section.heading}
              </h3>
              {section.body.map((paragraph) => (
                <p
                  key={paragraph}
                  className="mt-1 text-[12.5px] leading-relaxed text-ink-2"
                >
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

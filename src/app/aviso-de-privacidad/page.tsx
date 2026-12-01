import Image from "next/image";
import Link from "next/link";

export const metadata = {
  title: "Aviso de privacidad · Salud Vital",
  description:
    "Cómo Salud Vital trata tus datos personales y datos personales sensibles de salud.",
};

/** Versión del aviso vigente; se registra en `Consent.version`. */
const VERSION = "2026-01";

const SECCIONES: { titulo: string; parrafos: string[] }[] = [
  {
    titulo: "Quién es responsable de tus datos",
    parrafos: [
      "Salud Vital, Unidad de Atención Médica, con domicilio en Av. Constitución 1200, Col. Centro, es responsable del tratamiento de tus datos personales.",
      "Puedes contactarnos en privacidad@saludvital.mx para cualquier duda sobre este aviso.",
    ],
  },
  {
    titulo: "Qué datos tratamos",
    parrafos: [
      "Datos de identificación y contacto: nombre, fecha de nacimiento, sexo, teléfono, correo electrónico, domicilio y contacto de emergencia.",
      "Datos personales sensibles de salud: motivo de consulta, antecedentes, exploración, diagnósticos, notas de evolución, estudios de laboratorio, recetas, mediciones corporales, fotografías clínicas y registros de ánimo.",
      "Datos de pago: no almacenamos el número completo de tu tarjeta. Solo conservamos la marca, los últimos cuatro dígitos y un token del proveedor de pagos.",
    ],
  },
  {
    titulo: "Para qué los usamos",
    parrafos: [
      "Para brindarte atención médica, integrar tu expediente clínico electrónico conforme a la NOM-004-SSA3-2012, agendar y confirmar tus citas, emitir recetas e indicaciones, entregar resultados de laboratorio, procesar pagos y mantener la bitácora de acceso que exige la NOM-024-SSA3-2012.",
      "No usamos tus datos de salud con fines publicitarios ni los compartimos con terceros con fines comerciales.",
    ],
  },
  {
    titulo: "Cómo se separa tu información por área",
    parrafos: [
      "Cada área de la clínica (Fisioterapia, Nutrición, Psicología, Medicina general, Especialidades y Laboratorio) guarda tu expediente por separado. Un profesional solo ve el expediente de su especialidad y únicamente de pacientes a los que atiende.",
      "Para que un área vea información de otra hace falta una referencia interna que tú autorices expresamente. Ese acceso es de solo lectura, se limita a los elementos que autorices, tiene una vigencia definida y queda registrado cada vez que alguien lo consulta.",
      "Las notas de Psicología, tus respuestas a las actividades y tus registros de ánimo nunca forman parte de una referencia interna ni se comparten con otra área, bajo ninguna circunstancia.",
      "El personal administrativo (recepción, dirección, marketing, farmacia y laboratorio) nunca tiene acceso al contenido clínico: solo ve citas, pagos y ocupación de consultorios.",
    ],
  },
  {
    titulo: "Transferencias",
    parrafos: [
      "No transferimos tus datos a terceros sin tu consentimiento, salvo cuando la ley lo exija o cuando sea necesario para atender una urgencia médica.",
      "Los proveedores que nos dan servicio (pasarela de pago, almacenamiento y mensajería) tratan los datos estrictamente por nuestra cuenta y bajo obligaciones de confidencialidad.",
    ],
  },
  {
    titulo: "Tus derechos ARCO",
    parrafos: [
      "Puedes acceder, rectificar, cancelar u oponerte al tratamiento de tus datos. Desde tu perfil en la app puedes consultar y exportar tu información en cualquier momento.",
      "Para solicitar la cancelación escribe a privacidad@saludvital.mx. Ten en cuenta que el expediente clínico debe conservarse al menos cinco años conforme a la NOM-004-SSA3-2012, por lo que la cancelación puede quedar limitada por esa obligación legal.",
      "Responderemos tu solicitud en un plazo máximo de veinte días hábiles.",
    ],
  },
  {
    titulo: "Seguridad",
    parrafos: [
      "Usamos cifrado en tránsito, control de acceso por rol, autenticación con contraseña protegida, bitácoras de acceso y auditoría inmutables, y sesiones con expiración.",
      "Si detectamos una vulneración que afecte de forma significativa tus derechos, te lo notificaremos.",
    ],
  },
  {
    titulo: "Cambios a este aviso",
    parrafos: [
      `Esta es la versión ${VERSION}. Cualquier cambio se publicará en esta misma página y te lo haremos saber dentro de la app antes de que entre en vigor.`,
    ],
  },
];

export default function AvisoDePrivacidadPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <main className="mx-auto w-full max-w-[720px] px-5 pb-16 pt-10">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2.5"
          aria-label="Ir al inicio de Salud Vital"
        >
          <Image
            src="/brand/isotipo.svg"
            alt=""
            width={38}
            height={38}
            className="h-[38px] w-[38px]"
          />
          <span>
            <span className="block font-display text-[17px] font-bold text-navy">
              Salud Vital
            </span>
            <span className="sv-label block text-muted">
              Unidad de atención médica
            </span>
          </span>
        </Link>

        <h1 className="text-[28px] font-bold leading-tight text-navy">
          Aviso de privacidad
        </h1>
        <p className="mt-2 text-[13px] text-muted">
          Versión {VERSION} · Tus datos de salud son datos personales sensibles
          conforme a la Ley Federal de Protección de Datos Personales en
          Posesión de los Particulares.
        </p>

        <div className="mt-8 space-y-7">
          {SECCIONES.map((seccion) => (
            <section key={seccion.titulo}>
              <h2 className="text-[17px] font-bold text-navy">
                {seccion.titulo}
              </h2>
              <div className="mt-2 space-y-2.5">
                {seccion.parrafos.map((parrafo, i) => (
                  <p key={i} className="text-[13.5px] leading-relaxed text-ink-2">
                    {parrafo}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <p className="mt-10 rounded-[14px] bg-bg-2 p-4 text-[12px] leading-relaxed text-muted">
          Este texto es una base de trabajo para el prototipo funcional.
          Consideraciones normativas a validar con asesoría legal antes de
          publicarlo.
        </p>
      </main>
    </div>
  );
}

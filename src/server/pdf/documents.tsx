import "server-only";

import {
  Circle,
  Document,
  /*
   * Con su nombre propio chocaría con el `Image` de Next, que la regla
   * `jsx-a11y/alt-text` da por una imagen de HTML y reclama un `alt` que
   * este componente no tiene: lo suyo es dibujar en el PDF.
   */
  Image as PdfImage,
  Page,
  Path,
  Rect,
  StyleSheet,
  Svg,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import { longDate, money, shortDate } from "@/lib/format";
import { doseLine } from "@/lib/exercise-dose";

/**
 * Documentos PDF reales (spec §2, §7.8, §9.2).
 * Membrete, cédula profesional y firma electrónica interna verificable
 * (hash + sello de tiempo), conforme a lo descrito en §13.
 *
 * **Los acentos se escriben.** Las fuentes estándar del PDF usan
 * WinAnsiEncoding, que incluye á é í ó ú ñ ü ¿ ¡ y las comillas angulares; se
 * comprobó leyendo el flujo del documento. Una receta que dice "Cedula
 * profesional" y "34 anos" es la que el paciente lleva a la farmacia, así que
 * no hay motivo para dejarla así.
 */

const NAVY = "#0E3B52";
const MUTED = "#55677A";
const LINE = "#E2E9F2";
const ICE = "#EAF1FB";
const SKY = "#A9C6EE";

const styles = StyleSheet.create({
  page: {
    paddingTop: 42,
    paddingHorizontal: 44,
    paddingBottom: 60,
    fontSize: 10,
    color: NAVY,
    fontFamily: "Helvetica",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1.5,
    borderBottomColor: NAVY,
    paddingBottom: 12,
    marginBottom: 18,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  brand: { fontSize: 18, fontFamily: "Helvetica-Bold", color: NAVY },
  brandSub: { fontSize: 7.5, color: MUTED, letterSpacing: 1, marginTop: 2 },
  brandPlace: { fontSize: 7.5, color: MUTED, marginTop: 2 },
  docKind: { fontSize: 11, fontFamily: "Helvetica-Bold", textAlign: "right" },
  docMeta: { fontSize: 8, color: MUTED, textAlign: "right", marginTop: 2 },
  block: { marginBottom: 14 },
  label: {
    fontSize: 7.5,
    color: MUTED,
    letterSpacing: 0.8,
    fontFamily: "Helvetica-Bold",
    marginBottom: 3,
  },
  value: { fontSize: 10.5, lineHeight: 1.4 },
  twoCols: { flexDirection: "row", gap: 24 },
  col: { flex: 1 },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginBottom: 7,
    marginTop: 4,
  },
  item: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
    paddingBottom: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: LINE,
  },
  itemIndex: { width: 14, fontFamily: "Helvetica-Bold" },
  itemBody: { flex: 1 },
  itemName: { fontFamily: "Helvetica-Bold", fontSize: 10.5 },
  itemDose: { color: MUTED, marginTop: 2, fontSize: 9.5 },
  itemNote: { color: MUTED, marginTop: 1, fontSize: 9 },
  itemNoteStrong: {
    marginTop: 3,
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
  },
  /*
   * Ilustración del ejercicio. La caja mide siempre lo mismo —108 × 81, la
   * proporción 4:3 del catálogo— aunque el dibujo falte o venga de otra
   * forma: así la columna de texto arranca a la misma altura en todas las
   * filas y la hoja no se escalona.
   *
   * De los 524 pt útiles de la página, la ilustración se lleva 108 y las
   * casillas de los días 123; quedan unos 255 para el texto, que es donde
   * entran las indicaciones más largas del catálogo en cuatro renglones.
   */
  thumb: {
    width: 108,
    height: 81,
    borderWidth: 0.5,
    borderColor: LINE,
    borderRadius: 3,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
  thumbImage: { width: "100%", height: "100%", objectFit: "contain" },
  thumbEmpty: {
    fontSize: 6.5,
    color: MUTED,
    textAlign: "center",
    paddingHorizontal: 3,
  },
  /* Casillas para marcar los días en papel. */
  checkRow: { flexDirection: "row", gap: 3, paddingTop: 2 },
  checkBox: {
    width: 15,
    height: 15,
    borderWidth: 0.7,
    borderColor: LINE,
    borderRadius: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  checkDay: { fontSize: 6, color: MUTED },
  tableHead: {
    flexDirection: "row",
    backgroundColor: ICE,
    paddingVertical: 5,
    paddingHorizontal: 7,
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 5,
    paddingHorizontal: 7,
    borderBottomWidth: 0.5,
    borderBottomColor: LINE,
  },
  th: { fontSize: 8, fontFamily: "Helvetica-Bold", color: MUTED },
  td: { fontSize: 9.5 },
  notice: {
    backgroundColor: ICE,
    padding: 10,
    borderRadius: 6,
    fontSize: 9,
    lineHeight: 1.45,
    marginTop: 6,
  },
  footer: {
    position: "absolute",
    bottom: 26,
    left: 44,
    right: 44,
    borderTopWidth: 0.5,
    borderTopColor: LINE,
    paddingTop: 8,
  },
  signature: { fontSize: 8, color: MUTED, lineHeight: 1.4 },
  signatureOk: { fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#0F7A5E" },
});

/**
 * Datos de la clínica que encabezan el documento.
 *
 * La sucursal se pasa desde fuera porque el membrete de una receta tiene que
 * decir dónde se expidió (NOM-004: institución que la emite). Si no llega, el
 * documento sale igual con el nombre de la marca: es preferible a no poder
 * emitirlo.
 */
export type ClinicIdentity = {
  name: string;
  tagline: string;
  branchName: string | null;
  address: string | null;
  phone: string | null;
};

export const CLINIC_DEFAULT: ClinicIdentity = {
  name: "Salud Vital",
  tagline: "Unidad de atención médica",
  branchName: null,
  address: null,
  phone: null,
};

/**
 * Isotipo de la marca, dibujado con primitivas vectoriales.
 *
 * No se carga `public/brand/isotipo.svg`: `@react-pdf` no interpreta archivos
 * SVG, solo sus propias primitivas, y un PNG se vería borroso al imprimir.
 * Las coordenadas son las mismas que las del archivo —hay que tocar los dos
 * cuando llegue el isotipo definitivo, y el README lo advierte.
 */
function Isotipo({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x={0} y={0} width={64} height={64} rx={16} fill={NAVY} />
      <Path
        d="M14 34h8l4-10 7 20 4-10h13"
        stroke={SKY}
        strokeWidth={3.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Circle cx={32} cy={18} r={4} fill={SKY} />
    </Svg>
  );
}

type Header = {
  kind: string;
  folio: string;
  issuedAt: Date;
  clinic?: ClinicIdentity;
};

function Letterhead({ kind, folio, issuedAt, clinic = CLINIC_DEFAULT }: Header) {
  const lugar = [clinic.branchName, clinic.address]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.header}>
      <View style={styles.brandRow}>
        <Isotipo />
        <View>
          <Text style={styles.brand}>{clinic.name}</Text>
          <Text style={styles.brandSub}>{clinic.tagline.toUpperCase()}</Text>
          {lugar ? <Text style={styles.brandPlace}>{lugar}</Text> : null}
          {clinic.phone ? (
            <Text style={styles.brandPlace}>Tel. {clinic.phone}</Text>
          ) : null}
        </View>
      </View>
      <View>
        <Text style={styles.docKind}>{kind}</Text>
        <Text style={styles.docMeta}>Folio {folio}</Text>
        <Text style={styles.docMeta}>{longDate(issuedAt)}</Text>
      </View>
    </View>
  );
}

function SignatureFooter({
  professional,
  cedula,
  hash,
  signedAt,
}: {
  professional: string;
  cedula: string;
  hash: string;
  signedAt: Date;
}) {
  return (
    <View style={styles.footer} fixed>
      <Text style={styles.signatureOk}>Firma electrónica verificada</Text>
      <Text style={styles.signature}>
        {professional} · Cédula profesional {cedula}
      </Text>
      <Text style={styles.signature}>
        Sello de tiempo {signedAt.toISOString()} · Huella {hash.slice(0, 32)}…
      </Text>
      <Text style={styles.signature}>
        Firma interna verificable del sistema; no sustituye a la e.firma del SAT.
        Documento sin validez para medicamentos controlados.
      </Text>
    </View>
  );
}

function PatientBlock({
  patientName,
  folio,
  age,
  sex,
  allergies,
}: {
  patientName: string;
  folio: string;
  age: number;
  sex: string;
  allergies: string;
}) {
  return (
    <View style={[styles.block, styles.twoCols]}>
      <View style={styles.col}>
        <Text style={styles.label}>PACIENTE</Text>
        <Text style={styles.value}>{patientName}</Text>
        <Text style={styles.itemNote}>
          Expediente {folio} · {age} años ·{" "}
          {sex === "F" ? "Mujer" : sex === "M" ? "Hombre" : "No especificado"}
        </Text>
      </View>
      <View style={styles.col}>
        <Text style={styles.label}>ALERGIAS</Text>
        <Text style={styles.value}>{allergies}</Text>
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ Receta

export type PrescriptionPdfInput = {
  folio: string;
  issuedAt: Date;
  validUntil: Date;
  patientName: string;
  patientFolio: string;
  patientAge: number;
  patientSex: string;
  allergies: string;
  professionalName: string;
  specialty: string;
  cedula: string;
  items: {
    drug: string;
    dose: string;
    frequency: string;
    duration: string;
    notes?: string;
  }[];
  indications?: string | null;
  signatureHash: string;
  clinic?: ClinicIdentity;
};

function PrescriptionDoc(props: PrescriptionPdfInput) {
  return (
    <Document
      title={`Receta ${props.folio} · Salud Vital`}
      author="Salud Vital"
      language="es-MX"
    >
      <Page size="LETTER" style={styles.page}>
        <Letterhead
          kind="RECETA MÉDICA"
          folio={props.folio}
          issuedAt={props.issuedAt}
          clinic={props.clinic}
        />

        <View style={[styles.block, styles.twoCols]}>
          <View style={styles.col}>
            <Text style={styles.label}>MÉDICO TRATANTE</Text>
            <Text style={styles.value}>{props.professionalName}</Text>
            <Text style={styles.itemNote}>
              {props.specialty} · Cédula profesional {props.cedula}
            </Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>VIGENCIA</Text>
            <Text style={styles.value}>Hasta el {shortDate(props.validUntil)}</Text>
            <Text style={styles.itemNote}>30 días a partir de su emisión</Text>
          </View>
        </View>

        <PatientBlock
          patientName={props.patientName}
          folio={props.patientFolio}
          age={props.patientAge}
          sex={props.patientSex}
          allergies={props.allergies}
        />

        <Text style={styles.sectionTitle}>Medicamentos</Text>
        {props.items.map((item, index) => (
          <View key={index} style={styles.item}>
            <Text style={styles.itemIndex}>{index + 1}.</Text>
            <View style={styles.itemBody}>
              <Text style={styles.itemName}>{item.drug}</Text>
              <Text style={styles.itemDose}>
                {item.dose} · {item.frequency} · {item.duration}
              </Text>
              {item.notes ? <Text style={styles.itemNote}>{item.notes}</Text> : null}
            </View>
          </View>
        ))}

        {props.indications ? (
          <>
            <Text style={styles.sectionTitle}>Indicaciones</Text>
            <Text style={styles.notice}>{props.indications}</Text>
          </>
        ) : null}

        <SignatureFooter
          professional={props.professionalName}
          cedula={props.cedula}
          hash={props.signatureHash}
          signedAt={props.issuedAt}
        />
      </Page>
    </Document>
  );
}

export function renderPrescriptionPdf(input: PrescriptionPdfInput) {
  return renderToBuffer(<PrescriptionDoc {...input} />);
}

// ------------------------------------------------------------ Indicaciones

export type InstructionsPdfInput = {
  folio: string;
  issuedAt: Date;
  patientName: string;
  patientFolio: string;
  patientAge: number;
  patientSex: string;
  allergies: string;
  professionalName: string;
  specialty: string;
  cedula: string;
  rows: { indication: string; frequency: string }[];
  observations?: string | null;
  signatureHash: string;
  clinic?: ClinicIdentity;
};

function InstructionsDoc(props: InstructionsPdfInput) {
  return (
    <Document title={`Indicaciones ${props.folio} · Salud Vital`} language="es-MX">
      <Page size="LETTER" style={styles.page}>
        <Letterhead
          kind="INDICACIONES"
          folio={props.folio}
          issuedAt={props.issuedAt}
          clinic={props.clinic}
        />

        <PatientBlock
          patientName={props.patientName}
          folio={props.patientFolio}
          age={props.patientAge}
          sex={props.patientSex}
          allergies={props.allergies}
        />

        <View style={styles.block}>
          <Text style={styles.label}>EMITIDAS POR</Text>
          <Text style={styles.value}>{props.professionalName}</Text>
          <Text style={styles.itemNote}>
            {props.specialty} · Cédula profesional {props.cedula}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Indicaciones</Text>
        <View style={styles.tableHead}>
          <Text style={[styles.th, { flex: 2 }]}>INDICACIÓN</Text>
          <Text style={[styles.th, { flex: 1 }]}>FRECUENCIA / DURACIÓN</Text>
        </View>
        {props.rows.map((row, index) => (
          <View key={index} style={styles.tableRow}>
            <Text style={[styles.td, { flex: 2 }]}>{row.indication}</Text>
            <Text style={[styles.td, { flex: 1 }]}>{row.frequency}</Text>
          </View>
        ))}

        {props.observations ? (
          <>
            <Text style={styles.sectionTitle}>Observaciones</Text>
            <Text style={styles.notice}>{props.observations}</Text>
          </>
        ) : null}

        <SignatureFooter
          professional={props.professionalName}
          cedula={props.cedula}
          hash={props.signatureHash}
          signedAt={props.issuedAt}
        />
      </Page>
    </Document>
  );
}

export function renderInstructionsPdf(input: InstructionsPdfInput) {
  return renderToBuffer(<InstructionsDoc {...input} />);
}

// -------------------------------------------------- Resultado de laboratorio

export type LabReportPdfInput = {
  folio: string;
  studyName: string;
  patientName: string;
  patientFolio: string;
  patientAge: number;
  patientSex: string;
  sampleTakenAt: Date | null;
  validatedAt: Date;
  orderedBy: string | null;
  values: {
    analyte: string;
    value: string;
    unit: string;
    refRange: string;
    flag: string;
  }[];
  signatureHash: string;
  clinic?: ClinicIdentity;
};

const FLAG_LABEL: Record<string, string> = {
  NORMAL: "Normal",
  HIGH: "Alto",
  LOW: "Bajo",
};

function LabReportDoc(props: LabReportPdfInput) {
  return (
    <Document title={`${props.studyName} · Salud Vital`} language="es-MX">
      <Page size="LETTER" style={styles.page}>
        <Letterhead
          kind="RESULTADO DE LABORATORIO"
          folio={props.folio}
          issuedAt={props.validatedAt}
          clinic={props.clinic}
        />

        <View style={[styles.block, styles.twoCols]}>
          <View style={styles.col}>
            <Text style={styles.label}>PACIENTE</Text>
            <Text style={styles.value}>{props.patientName}</Text>
            <Text style={styles.itemNote}>
              Expediente {props.patientFolio} · {props.patientAge} años
            </Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>ESTUDIO</Text>
            <Text style={styles.value}>{props.studyName}</Text>
            <Text style={styles.itemNote}>
              {props.sampleTakenAt
                ? `Muestra ${shortDate(props.sampleTakenAt)}`
                : "Muestra sin registrar"}{" "}
              · Validado {shortDate(props.validatedAt)}
            </Text>
          </View>
        </View>

        {props.orderedBy ? (
          <View style={styles.block}>
            <Text style={styles.label}>SOLICITADO POR</Text>
            <Text style={styles.value}>{props.orderedBy}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Resultados</Text>
        <View style={styles.tableHead}>
          <Text style={[styles.th, { flex: 2 }]}>ANALITO</Text>
          <Text style={[styles.th, { flex: 1 }]}>RESULTADO</Text>
          <Text style={[styles.th, { flex: 1 }]}>REFERENCIA</Text>
          <Text style={[styles.th, { width: 50 }]}>ESTADO</Text>
        </View>
        {props.values.map((value, index) => (
          <View key={index} style={styles.tableRow}>
            <Text style={[styles.td, { flex: 2 }]}>{value.analyte}</Text>
            <Text style={[styles.td, { flex: 1 }]}>
              {value.value} {value.unit}
            </Text>
            <Text style={[styles.td, { flex: 1, color: MUTED }]}>{value.refRange}</Text>
            <Text
              style={[
                styles.td,
                {
                  width: 50,
                  fontFamily: "Helvetica-Bold",
                  color: value.flag === "NORMAL" ? "#0F7A5E" : "#B4540A",
                },
              ]}
            >
              {FLAG_LABEL[value.flag] ?? value.flag}
            </Text>
          </View>
        ))}

        <Text style={styles.notice}>
          Estos resultados deben interpretarse junto con tu historia clínica. Tu
          médico los revisará en tu próxima consulta.
        </Text>

        <View style={styles.footer} fixed>
          <Text style={styles.signatureOk}>Validado por el laboratorio</Text>
          <Text style={styles.signature}>
            Sello de tiempo {props.validatedAt.toISOString()} · Huella{" "}
            {props.signatureHash.slice(0, 32)}…
          </Text>
        </View>
      </Page>
    </Document>
  );
}

export function renderLabReportPdf(input: LabReportPdfInput) {
  return renderToBuffer(<LabReportDoc {...input} />);
}

// ------------------------------------------------------------- Comprobante

export type ReceiptPdfInput = {
  folio: string;
  issuedAt: Date;
  patientName: string;
  patientFolio: string;
  concept: string;
  professionalName: string;
  appointmentAt: Date;
  lines: { label: string; amount: number }[];
  total: number;
  method: string;
  clinic?: ClinicIdentity;
};

function ReceiptDoc(props: ReceiptPdfInput) {
  return (
    <Document title={`Comprobante ${props.folio} · Salud Vital`} language="es-MX">
      <Page size="LETTER" style={styles.page}>
        <Letterhead
          kind="COMPROBANTE DE PAGO"
          folio={props.folio}
          issuedAt={props.issuedAt}
          clinic={props.clinic}
        />

        <View style={[styles.block, styles.twoCols]}>
          <View style={styles.col}>
            <Text style={styles.label}>PACIENTE</Text>
            <Text style={styles.value}>{props.patientName}</Text>
            <Text style={styles.itemNote}>Expediente {props.patientFolio}</Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>FORMA DE PAGO</Text>
            <Text style={styles.value}>{props.method}</Text>
          </View>
        </View>

        <View style={styles.block}>
          <Text style={styles.label}>CONCEPTO</Text>
          <Text style={styles.value}>{props.concept}</Text>
          <Text style={styles.itemNote}>
            {props.professionalName} · {shortDate(props.appointmentAt)}
          </Text>
        </View>

        <View style={styles.tableHead}>
          <Text style={[styles.th, { flex: 3 }]}>DESCRIPCIÓN</Text>
          <Text style={[styles.th, { flex: 1, textAlign: "right" }]}>IMPORTE</Text>
        </View>
        {props.lines.map((line, index) => (
          <View key={index} style={styles.tableRow}>
            <Text style={[styles.td, { flex: 3 }]}>{line.label}</Text>
            <Text style={[styles.td, { flex: 1, textAlign: "right" }]}>
              {money(line.amount)}
            </Text>
          </View>
        ))}
        <View style={[styles.tableRow, { borderBottomWidth: 0 }]}>
          <Text style={[styles.td, { flex: 3, fontFamily: "Helvetica-Bold" }]}>
            Total
          </Text>
          <Text
            style={[
              styles.td,
              { flex: 1, textAlign: "right", fontFamily: "Helvetica-Bold" },
            ]}
          >
            {money(props.total)} MXN
          </Text>
        </View>

        <Text style={styles.notice}>
          Este comprobante no es una factura fiscal (CFDI). Si requieres
          facturación, solicítala en recepción con tus datos fiscales.
        </Text>
      </Page>
    </Document>
  );
}

export function renderReceiptPdf(input: ReceiptPdfInput) {
  return renderToBuffer(<ReceiptDoc {...input} />);
}

// ------------------------------------------------- Rutina de Fisioterapia

/**
 * Imagen lista para incrustar: los únicos dos formatos que `@react-pdf`
 * sabe dibujar. El WebP que admite el resto del sistema no entra aquí.
 */
export type ExerciseImage = { data: Buffer; format: "png" | "jpg" };

export type RoutinePdfInput = {
  folio: string;
  issuedAt: Date;
  programName: string;
  weekCurrent: number;
  weekTotal: number;
  estimatedMinutes: number;
  patientName: string;
  patientFolio: string;
  patientAge: number;
  patientSex: string;
  allergies: string;
  professionalName: string;
  specialty: string;
  cedula: string;
  exercises: {
    name: string;
    sets: number;
    repsOrTime: string;
    rest: string | null;
    rhythm: string | null;
    side: string | null;
    notes: string | null;
    instructions: string;
    /**
     * Ilustración del movimiento, ya leída del almacenamiento. Llega como
     * bytes y no como ruta ni URL porque `@react-pdf` se ejecuta en el
     * servidor sin sesión: pedirse a sí mismo la URL firmada sería una
     * petición HTTP de ida y vuelta por ejercicio, y las claves del
     * almacenamiento no son rutas públicas.
     *
     * `null` cuando el ejercicio no tiene imagen, cuando el archivo ya no
     * está o cuando el formato no es imprimible.
     */
    image: ExerciseImage | null;
  }[];
  /** Hay ilustraciones del catálogo importado sin revisar por la clínica. */
  hasProvisionalMedia: boolean;
  clinic?: ClinicIdentity;
};

/**
 * Rutina de ejercicios para llevarse a casa (spec §8.2).
 *
 * El paciente la hace sin nadie delante, así que la hoja lleva las
 * indicaciones completas de cada ejercicio y no solo la dosis, y la
 * ilustración del movimiento junto a cada uno: en papel no hay vídeo al que
 * recurrir cuando se le olvide cómo era, y un párrafo describiendo una
 * postura no sustituye a verla.
 *
 * Cuando un ejercicio no tiene imagen, su hueco se imprime igual y dice que
 * falta. Dejarlo en blanco haría pensar que el ejercicio no lleva dibujo, y
 * el hueco visible es lo que empuja a la clínica a completar el catálogo.
 *
 * Las casillas de los días se imprimen a propósito. Es lo que la clínica hacía
 * en papel y lo que consigue que la hoja se use en vez de acabar en un cajón;
 * además le da al fisioterapeuta algo que mirar en la siguiente sesión cuando
 * el paciente no usa la app.
 */
function RoutineDoc(props: RoutinePdfInput) {
  return (
    <Document
      title={`Rutina ${props.folio} · Salud Vital`}
      author="Salud Vital"
      language="es-MX"
    >
      <Page size="LETTER" style={styles.page}>
        <Letterhead
          kind="RUTINA DE EJERCICIOS"
          folio={props.folio}
          issuedAt={props.issuedAt}
          clinic={props.clinic}
        />

        <View style={[styles.block, styles.twoCols]}>
          <View style={styles.col}>
            <Text style={styles.label}>PROGRAMA</Text>
            <Text style={styles.value}>{props.programName}</Text>
            <Text style={styles.itemNote}>
              Semana {props.weekCurrent} de {props.weekTotal} · aprox.{" "}
              {props.estimatedMinutes} min por sesión
            </Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>FISIOTERAPEUTA</Text>
            <Text style={styles.value}>{props.professionalName}</Text>
            <Text style={styles.itemNote}>
              {props.specialty} · Cédula profesional {props.cedula}
            </Text>
          </View>
        </View>

        <PatientBlock
          patientName={props.patientName}
          folio={props.patientFolio}
          age={props.patientAge}
          sex={props.patientSex}
          allergies={props.allergies}
        />

        <Text style={styles.sectionTitle}>Ejercicios</Text>
        {props.exercises.map((exercise, index) => (
          <View key={index} style={styles.item} wrap={false}>
            <Text style={styles.itemIndex}>{index + 1}.</Text>
            <View style={styles.thumb}>
              {exercise.image ? (
                <PdfImage style={styles.thumbImage} src={exercise.image} />
              ) : (
                <Text style={styles.thumbEmpty}>Sin ilustración</Text>
              )}
            </View>
            <View style={styles.itemBody}>
              <Text style={styles.itemName}>{exercise.name}</Text>
              <Text style={styles.itemDose}>{doseLine(exercise)}</Text>
              <Text style={styles.itemNote}>{exercise.instructions}</Text>
              {exercise.notes ? (
                <Text style={styles.itemNoteStrong}>
                  Para ti: {exercise.notes}
                </Text>
              ) : null}
            </View>
            <View style={styles.checkRow}>
              {DIAS.map((dia, i) => (
                <View key={i} style={styles.checkBox}>
                  <Text style={styles.checkDay}>{dia}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}

        <Text style={styles.notice}>
          Marca una casilla cada día que completes el ejercicio. Si alguno te
          duele, detente y avísale a tu fisioterapeuta antes de la siguiente
          sesión: el dolor no forma parte del ejercicio.
          {props.hasProvisionalMedia
            ? " Las ilustraciones de esta hoja son orientativas y están pendientes de revisión: guíate por las indicaciones escritas."
            : ""}
        </Text>

        <View style={styles.footer} fixed>
          <Text style={styles.signature}>
            {props.professionalName} · Cédula profesional {props.cedula} ·{" "}
            {props.specialty}
          </Text>
          <Text style={styles.signature}>
            Emitida el {longDate(props.issuedAt)} · Expediente{" "}
            {props.patientFolio}
          </Text>
          <Text style={styles.signature}>
            Rutina personal: está calculada para tu caso y no debe seguirla otra
            persona.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

/** Iniciales de los días, de lunes a domingo. */
const DIAS = ["L", "M", "M", "J", "V", "S", "D"];

export function renderRoutinePdf(input: RoutinePdfInput) {
  return renderToBuffer(<RoutineDoc {...input} />);
}

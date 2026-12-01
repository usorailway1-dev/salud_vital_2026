import "server-only";

import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import { longDate, money, shortDate } from "@/lib/format";

/**
 * Documentos PDF reales (spec §2, §7.8, §9.2).
 * Membrete, cédula profesional y firma electrónica interna verificable
 * (hash + sello de tiempo), conforme a lo descrito en §13.
 */

const NAVY = "#0E3B52";
const MUTED = "#55677A";
const LINE = "#E2E9F2";
const ICE = "#EAF1FB";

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
  brand: { fontSize: 18, fontFamily: "Helvetica-Bold", color: NAVY },
  brandSub: { fontSize: 7.5, color: MUTED, letterSpacing: 1, marginTop: 2 },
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

type Header = {
  kind: string;
  folio: string;
  issuedAt: Date;
};

function Letterhead({ kind, folio, issuedAt }: Header) {
  return (
    <View style={styles.header}>
      <View>
        <Text style={styles.brand}>Salud Vital</Text>
        <Text style={styles.brandSub}>UNIDAD DE ATENCION MEDICA</Text>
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
      <Text style={styles.signatureOk}>Firma electronica verificada</Text>
      <Text style={styles.signature}>
        {professional} · Cedula profesional {cedula}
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
          Expediente {folio} · {age} anos · {sex === "F" ? "Mujer" : sex === "M" ? "Hombre" : "No especificado"}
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
};

function PrescriptionDoc(props: PrescriptionPdfInput) {
  return (
    <Document
      title={`Receta ${props.folio} · Salud Vital`}
      author="Salud Vital"
      language="es-MX"
    >
      <Page size="LETTER" style={styles.page}>
        <Letterhead kind="RECETA MEDICA" folio={props.folio} issuedAt={props.issuedAt} />

        <View style={[styles.block, styles.twoCols]}>
          <View style={styles.col}>
            <Text style={styles.label}>MEDICO TRATANTE</Text>
            <Text style={styles.value}>{props.professionalName}</Text>
            <Text style={styles.itemNote}>
              {props.specialty} · Cedula {props.cedula}
            </Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>VIGENCIA</Text>
            <Text style={styles.value}>Hasta el {shortDate(props.validUntil)}</Text>
            <Text style={styles.itemNote}>30 dias a partir de su emision</Text>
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
};

function InstructionsDoc(props: InstructionsPdfInput) {
  return (
    <Document title={`Indicaciones ${props.folio} · Salud Vital`} language="es-MX">
      <Page size="LETTER" style={styles.page}>
        <Letterhead kind="INDICACIONES" folio={props.folio} issuedAt={props.issuedAt} />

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
            {props.specialty} · Cedula {props.cedula}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Indicaciones</Text>
        <View style={styles.tableHead}>
          <Text style={[styles.th, { flex: 2 }]}>INDICACION</Text>
          <Text style={[styles.th, { flex: 1 }]}>FRECUENCIA / DURACION</Text>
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
        />

        <View style={[styles.block, styles.twoCols]}>
          <View style={styles.col}>
            <Text style={styles.label}>PACIENTE</Text>
            <Text style={styles.value}>{props.patientName}</Text>
            <Text style={styles.itemNote}>
              Expediente {props.patientFolio} · {props.patientAge} anos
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
          Estos resultados deben interpretarse junto con tu historia clinica. Tu
          medico los revisara en tu proxima consulta.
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
};

function ReceiptDoc(props: ReceiptPdfInput) {
  return (
    <Document title={`Comprobante ${props.folio} · Salud Vital`} language="es-MX">
      <Page size="LETTER" style={styles.page}>
        <Letterhead
          kind="COMPROBANTE DE PAGO"
          folio={props.folio}
          issuedAt={props.issuedAt}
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
          <Text style={[styles.th, { flex: 3 }]}>DESCRIPCION</Text>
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
          facturacion, solicitala en recepcion con tus datos fiscales.
        </Text>
      </Page>
    </Document>
  );
}

export function renderReceiptPdf(input: ReceiptPdfInput) {
  return renderToBuffer(<ReceiptDoc {...input} />);
}

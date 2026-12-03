import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";

/**
 * Informe de laboratorio de demostración para la semilla (spec §15).
 *
 * Es un PDF de verdad, no un archivo de relleno: la pantalla del paciente y la
 * del panel lo abren como abrirían el que suba el laboratorio, así que la
 * demostración muestra el flujo completo sin que nadie tenga que adjuntar algo
 * primero.
 *
 * No reutiliza `src/server/pdf/documents.tsx` a propósito: ese módulo declara
 * `server-only` y la semilla corre en Node a secas, fuera de Next.
 */

const NAVY = "#0E3B52";
const MUTED = "#55677A";
const LINE = "#E3E9F0";

const styles = StyleSheet.create({
  page: { padding: 42, fontSize: 10, color: NAVY, fontFamily: "Helvetica" },
  brand: { fontSize: 16, fontWeight: "bold" },
  sub: { fontSize: 9, color: MUTED, marginTop: 2 },
  rule: { borderBottomWidth: 1, borderBottomColor: LINE, marginVertical: 14 },
  title: { fontSize: 13, fontWeight: "bold", marginBottom: 8 },
  row: { flexDirection: "row", paddingVertical: 5 },
  cell: { flex: 1 },
  cellRight: { flex: 1, textAlign: "right" },
  head: {
    flexDirection: "row",
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    fontSize: 8,
    color: MUTED,
    textTransform: "uppercase",
  },
  foot: { marginTop: 24, fontSize: 8, color: MUTED, lineHeight: 1.5 },
});

export type SeedLabReport = {
  studyName: string;
  patientName: string;
  patientFolio: string;
  validatedAt: Date;
  orderedBy: string;
  values: Array<{ analyte: string; value: string; unit: string; refRange: string }>;
};

export function renderSeedLabReport(input: SeedLabReport): Promise<Buffer> {
  const fecha = input.validatedAt.toLocaleString("es-MX", {
    dateStyle: "long",
    timeStyle: "short",
  });

  return renderToBuffer(
    <Document title={`${input.studyName} · ${input.patientFolio}`}>
      <Page size="LETTER" style={styles.page}>
        <Text style={styles.brand}>Salud Vital · Laboratorio clínico</Text>
        <Text style={styles.sub}>
          Informe de resultados · validado el {fecha}
        </Text>
        <View style={styles.rule} />

        <Text style={styles.title}>{input.studyName}</Text>
        <Text style={styles.sub}>
          {input.patientName} · Expediente {input.patientFolio}
        </Text>
        <Text style={styles.sub}>Solicitado por {input.orderedBy}</Text>

        <View style={{ marginTop: 16 }}>
          <View style={styles.head}>
            <Text style={styles.cell}>Analito</Text>
            <Text style={styles.cellRight}>Resultado</Text>
            <Text style={styles.cellRight}>Referencia</Text>
          </View>
          {input.values.map((row) => (
            <View key={row.analyte} style={styles.row}>
              <Text style={styles.cell}>{row.analyte}</Text>
              <Text style={styles.cellRight}>
                {row.value} {row.unit}
              </Text>
              <Text style={styles.cellRight}>{row.refRange}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.foot}>
          Documento de demostración generado por los datos semilla de Salud
          Vital. No corresponde a ninguna persona real ni tiene validez clínica.
        </Text>
      </Page>
    </Document>,
  );
}

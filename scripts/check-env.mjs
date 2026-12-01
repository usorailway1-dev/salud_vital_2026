/**
 * Comprueba las variables sin las que no tiene sentido arrancar.
 *
 * Corre como primer paso de `start:railway`, antes de las migraciones. La
 * alternativa sería dejar que cada módulo falle por su cuenta más adelante,
 * y para entonces `prisma migrate deploy` ya habría creado una base nueva en
 * el disco efímero del contenedor: la app arrancaría "bien", vacía, y se
 * borraría en el siguiente despliegue. Un fallo ruidoso aquí es mucho más
 * barato que ese silencio.
 */

const REQUERIDAS = [
  {
    nombre: "DATABASE_URL",
    ayuda:
      'En Railway debe apuntar al volumen, p. ej. "file:/data/prod.db". Sin eso la base vive en el disco del contenedor y se pierde en cada despliegue.',
  },
  {
    nombre: "APP_SECRET",
    ayuda:
      "Firma las sesiones, los QR de llegada y las URLs de archivos. Genera uno con: openssl rand -base64 48",
  },
];

const faltantes = REQUERIDAS.filter(({ nombre }) => !process.env[nombre]?.trim());

if (faltantes.length > 0) {
  console.error("\n✖ Faltan variables de entorno para arrancar:\n");
  for (const { nombre, ayuda } of faltantes) {
    console.error(`  ${nombre}\n    ${ayuda}\n`);
  }
  console.error("Defínelas en Railway → Variables y vuelve a desplegar.\n");
  process.exit(1);
}

// Avisa, sin detener el arranque: puede ser intencional en una demo interna.
if (
  process.env.APP_SECRET?.includes("cambiar-en-produccion") &&
  process.env.NODE_ENV === "production"
) {
  console.warn(
    "⚠ APP_SECRET es el de ejemplo. Genera uno propio: openssl rand -base64 48",
  );
}

const almacen = process.env.STORAGE_LOCAL_DIR;
if (process.env.NODE_ENV === "production" && (!almacen || almacen.startsWith("."))) {
  console.warn(
    `⚠ STORAGE_LOCAL_DIR=${almacen ?? "(sin definir)"} apunta al disco del contenedor.\n` +
      "  Las fotos, los adjuntos y los videos se perderán en el próximo despliegue.\n" +
      "  En Railway debería ser una ruta del volumen, p. ej. /data/storage",
  );
}

console.info("· Variables de entorno en orden.");

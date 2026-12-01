/** Arranca el planificador de tareas una sola vez, en el runtime de Node. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startScheduler } = await import("@/server/jobs");
  startScheduler();
}

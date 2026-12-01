import { redirect } from "next/navigation";
import { getCurrentUser, homePathFor } from "@/lib/auth";

/** Landing mínima: redirige según el rol (spec §2). */
export default async function RootPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  redirect(homePathFor(user.roles));
}

import { redirect } from "next/navigation";

import { getCurrentUser, homePathFor } from "@/lib/auth";
import { allowedAdminAreas } from "@/server/queries/admin";

export const dynamic = "force-dynamic";

/** `/admin` lleva a la primera sección que el rol puede ver (spec §9). */
export default async function AdminIndexPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const areas = allowedAdminAreas(user);
  if (areas.length === 0) redirect(homePathFor(user.roles));

  redirect(`/admin/${areas[0]}`);
}

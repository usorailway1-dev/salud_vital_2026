"use client";

import { useState } from "react";

import { PromotionCalendar } from "@/components/admin/marketing/promotion-calendar";
import { PromotionEditor } from "@/components/admin/marketing/promotion-editor";
import type { MarketingBoard, PromotionRow } from "@/server/queries/marketing";

/**
 * Marketing (spec §9.4): el calendario y, encima, el editor con vista previa.
 */
export function MarketingView({
  board,
  canWrite,
}: {
  board: MarketingBoard;
  canWrite: boolean;
}) {
  const [editing, setEditing] = useState<PromotionRow | "nueva" | null>(null);

  return (
    <>
      <PromotionCalendar
        promotions={board.promotions}
        canWrite={canWrite}
        onNew={() => setEditing("nueva")}
        onEdit={setEditing}
      />

      {editing && (
        <PromotionEditor
          // La llave remonta el formulario: sin ella se quedarían dentro los
          // valores de la promoción anterior.
          key={editing === "nueva" ? "nueva" : editing.id}
          promotion={editing === "nueva" ? null : editing}
          board={board}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

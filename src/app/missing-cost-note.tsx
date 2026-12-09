import { missingCostNote } from "@/lib/cost";

/** The note on cost that the price table cannot price; nothing when no model is missing. */
export function MissingCostNote({ models }: { models: readonly string[] }) {
  const note = missingCostNote(models);
  return note === null ? null : <p className="note">{note}</p>;
}

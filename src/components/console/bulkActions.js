import { keryx } from "@/api/keryxClient";
import { deleteRows } from "@/lib/console/deleteRows";
import { takeOutMany } from "./setlistActions";

// Excluir several (owner 2026-10-21, M5 = A; the rules and the words are
// src/lib/console/bulkDelete.js, the steps deleteRows.js): what is in use is
// read from the store when the question is asked (never the lists on screen,
// which may lag), ONE question, then the rows go one by one and the Setlist
// items that pointed at them leave their setlists, each culto numbered again
// once.
export const deleteSeveral = (args) => deleteRows({ entities: keryx.entities, me: () => keryx.auth.me(), takeOutMany }, args);

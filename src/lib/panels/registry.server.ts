// One entry per supported panel. A new panel needs a reader here, its label in `panel-fields.ts`
// and nothing else: the rest of the app only sees `PanelInstance`.
import type { PanelKind } from "../panel-fields";
import { listAmp } from "./amp.server";
import { PanelError } from "./http.server";
import type { PanelInstance } from "./parse";
import { listPterodactyl } from "./pterodactyl.server";

export type PanelConnection = { url: string; user: string; secret: string };

const readers: Record<PanelKind, (conn: PanelConnection) => Promise<PanelInstance[]>> = {
  amp: listAmp,
  pterodactyl: listPterodactyl,
};

const MAX_INSTANCES = 200;

export async function listInstances(kind: PanelKind, conn: PanelConnection): Promise<PanelInstance[]> {
  try {
    return (await readers[kind](conn)).slice(0, MAX_INSTANCES);
  } catch (error) {
    if (error instanceof PanelError) throw error;
    console.error(`Reading the ${kind} panel failed:`, error instanceof Error ? error.message : error);
    throw new PanelError("unexpected");
  }
}

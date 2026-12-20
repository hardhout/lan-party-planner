import { z } from "zod";
import { PanelError, panelJson } from "./http.server";
import { ampInstances, type PanelInstance } from "./parse";
import type { PanelConnection } from "./registry.server";

const loginShape = z.object({ success: z.boolean(), sessionID: z.string().nullish() });

/** Signs in to AMP, asks its controller for every instance and signs out again. */
export async function listAmp(conn: PanelConnection): Promise<PanelInstance[]> {
  const api = (method: string) => `${conn.url}/API/${method}`;
  const login = loginShape.safeParse(
    await panelJson(api("Core/Login"), { method: "POST", body: { username: conn.user, password: conn.secret, token: "", rememberMe: false } }),
  );
  const session = login.success && login.data.success ? login.data.sessionID : null;
  if (!session) throw new PanelError("auth");
  // Older AMP reads the session from the body, newer AMP from the header; send both.
  const signed = { method: "POST" as const, headers: { authorization: `Bearer ${session}` }, body: { SESSIONID: session } };
  try {
    const raw = await panelJson(api("ADSModule/GetInstances"), signed);
    // AMP answers a refused call with a message object instead of a list.
    if (!Array.isArray(raw)) throw new PanelError("auth");
    return ampInstances(raw);
  } finally {
    void panelJson(api("Core/Logout"), signed).catch(() => undefined);
  }
}

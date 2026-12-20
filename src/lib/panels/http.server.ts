// Talks to a panel the organizer pointed the app at. Every failure becomes a short message
// that is safe to show; whatever the panel answered is never passed on.
export type PanelFailure = "unreachable" | "auth" | "redirect" | "unexpected";

const MESSAGES: Record<PanelFailure, string> = {
  unreachable: "The panel can't be reached at that address.",
  auth: "The panel refused the sign-in details.",
  redirect: "That address forwards to another one. Enter the address the panel finally opens at.",
  unexpected: "The panel answered in a way this app doesn't understand.",
};

export class PanelError extends Error {
  constructor(readonly kind: PanelFailure) {
    super(MESSAGES[kind]);
  }
}

export async function panelJson(url: string, init: { method: "GET" | "POST"; headers?: Record<string, string>; body?: unknown }): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method,
      // Redirects are not followed: a forwarded request could carry the sign-in details somewhere else.
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { accept: "application/json", ...(init.body === undefined ? {} : { "content-type": "application/json" }), ...init.headers },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  } catch {
    throw new PanelError("unreachable");
  }
  if (res.status >= 300 && res.status < 400) throw new PanelError("redirect");
  if (res.status === 401 || res.status === 403) throw new PanelError("auth");
  if (!res.ok) throw new PanelError("unexpected");
  try {
    return await res.json();
  } catch {
    throw new PanelError("unexpected");
  }
}

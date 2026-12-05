import type { ClientMessage, ClientMessageType } from "../protocol";

// ---------------------------------------------------------------------------
// validateMessage.ts — NEW (Exercise 7, Demo 9): runtime validation on the server
// ---------------------------------------------------------------------------
// THEORY: TypeScript types (protocol.ts) only exist while WE compile OUR code.
// When the server runs, they are gone. And the sender is not necessarily our React
// app: anyone can open a WebSocket to ws://…/ws (a script, the browser console, a
// modified copy of the page) and send ANY text. So the server checks every message
// itself, at the boundary, BEFORE anything else looks at it.
//
// The idea is "parse, don't trust":
//   input:  raw text (unknown, untrusted)
//   output: either { ok: true,  message } -> a message that REALLY is a ClientMessage
//           or     { ok: false, error }   -> a short reason, safe to send back
// After this function, the rest of the server can rely on the types again.

// The result: a discriminated union again (same idea as the protocol, Demo 4).
export type ValidationResult = { ok: true; message: ClientMessage } | { ok: false; error: string };

// The message types the server accepts. `satisfies` makes TypeScript check that
// every entry is a real ClientMessage type (a typo here would be a compile error).
const KNOWN_TYPES = ["toggle-bookmark", "request-state"] satisfies ClientMessageType[];

// Small helper: is this value a plain object like { ... }?
// typeof null is "object" and arrays are objects too, so both are excluded on purpose.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Checks one incoming text message, step by step. Each step either rejects with a
// reason or narrows what we know, until we have a fully checked ClientMessage.
//   knownEvidenceIds = the ids from public/data/evidence.json (loaded once in index.ts)
export function validateClientMessage(
  text: string,
  knownEvidenceIds: ReadonlySet<string>,
): ValidationResult {
  // Step 1: is it JSON at all? JSON.parse throws on broken text, so try/catch.
  // The result type is `unknown`, NOT ClientMessage: we know nothing about it yet.
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "Message is not valid JSON." };
  }

  // Step 2: is it an object? "42", "null", "[]" and "\"hi\"" are valid JSON, but not messages.
  if (!isPlainObject(data)) {
    return { ok: false, error: "Message must be a JSON object." };
  }

  // Step 3: does it have a `type` we know? (includes() needs a string, so check that first)
  const type = data.type;
  if (typeof type !== "string" || !(KNOWN_TYPES as string[]).includes(type)) {
    return { ok: false, error: `Unknown message type: ${JSON.stringify(type ?? null)}.` };
  }

  // Step 4: check the fields that THIS type needs.
  if (type === "request-state") {
    // No extra fields needed. We build a NEW object instead of passing `data` on, so
    // extra fields a client might add ({ type, admin: true, ... }) never reach our code.
    return { ok: true, message: { type: "request-state" } };
  }

  // type === "toggle-bookmark" (the only one left)
  const evidenceId = data.evidenceId;
  if (typeof evidenceId !== "string") {
    return { ok: false, error: "toggle-bookmark needs an evidenceId (text)." };
  }
  // Step 5: does this evidence really exist in the case data? Without this check a
  // client could fill the shared set with made-up ids ("E999", "<script>…", 10 000 ids)
  // that every other tab then receives.
  if (!knownEvidenceIds.has(evidenceId)) {
    return { ok: false, error: `Unknown evidence id: ${JSON.stringify(evidenceId)}.` };
  }

  // Everything checked: build a clean message with only the fields we expect.
  return { ok: true, message: { type: "toggle-bookmark", evidenceId } };
}

// ---------------------------------------------------------------------------
// protocol.ts — NEW (Exercise 7, Demo 4): the WebSocket message protocol
// ---------------------------------------------------------------------------
// THEORY: a WebSocket only carries text. It has no URL per action and no status
// code like HTTP. So WE decide what a message looks like, and write it down here.
//
// This ONE file is imported by BOTH sides:
//   - the browser: workspace/LiveConnection.tsx
//   - the server:  server/index.ts
// If someone renames a field or adds a message type here, TypeScript shows an error
// on whichever side does not match yet. Without a shared file, each side would keep
// its own copy, the copies would slowly drift apart, and we would only find out at
// runtime (a message that silently does nothing).
//
// Only TYPES live here (no code). Types disappear when the code runs, so this file
// costs nothing at runtime and both the browser bundle and Node can import it.
//
// Each message is a "discriminated union": a list of object shapes, and every shape
// has a `type` field with a fixed text value. Checking `type` (switch / if) tells
// TypeScript exactly which shape it is, so it knows which other fields exist.

// Browser -> server: what a tab can ask the server to do.
export type ClientMessage =
  // "Add this evidence id if it is missing, remove it if it is there." (Demo 6)
  | { type: "toggle-bookmark"; evidenceId: string }
  // "Send me the current shared state again." (used after joining/reconnecting, Demo 5 + 8)
  | { type: "request-state" };

// Server -> browser: what the server can tell a tab.
export type ServerMessage =
  // Only to the tab that just connected: "this is your display name". (Demo 3)
  | { type: "welcome"; name: string }
  // Only to one tab: the full current bookmark list, as an answer to joining or request-state.
  | { type: "workspace-state"; bookmarks: string[] }
  // To every tab: the full bookmark list after someone changed it. (Demo 6)
  | { type: "bookmarks-updated"; bookmarks: string[] }
  // To every tab: the full list of connected names after someone joined or left. (Demo 3)
  | { type: "presence-updated"; names: string[] }
  // NEW (Demo 9): only to the tab that sent an invalid message: "this was rejected, and why".
  // Added as a NEW member, so none of the existing message shapes had to change.
  | { type: "error"; message: string };

// Handy names for "just the type text": "toggle-bookmark" | "request-state", etc.
// Used for logging and, later, for checking that an incoming type is a known one.
export type ClientMessageType = ClientMessage["type"];
export type ServerMessageType = ServerMessage["type"];

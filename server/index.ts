import express from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws"; // NEW (Exercise 7): WebSocket library
// NEW (Exercise 7, Demo 4): the SAME message types the browser uses (one shared file).
// "import type" = only types, removed completely when Node runs this file.
// CHANGED (Demo 9): no protocol import needed here any more. validateMessage.ts
// returns an already-checked ClientMessage, and WorkspaceSession.ts does the sending.
// NEW (Demo 5): the shared Workspace (connections + bookmarks) as one object.
// Note the ".ts" at the end: Node needs the real file name to load a local file.
import { WorkspaceSession } from "./WorkspaceSession.ts";
// NEW (Demo 9): checks every incoming message before the server acts on it.
import { validateClientMessage } from "./validateMessage.ts";

// CHANGED (Exercise 7, Demo 4): this file was index.js and is now index.ts, so the
// server can use the shared protocol types. Node 24 runs .ts files directly: it strips
// the types away before running, no build step. Start it with: npm run server

// THEORY: the backend does not make up data. It reads the same JSON files the
// app loaded before and sends them out. It only gives data (GET), it never changes it.
const app = express();
const PORT = 3001;

// Where the JSON files live: public/data (one folder up from /server).
const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(here, "..", "public", "data");

// Middleware = sees EVERY request before the route does. Test switches in the address:
//   ?delay=3000  -> answer after 3000 ms
//   ?error=true  -> answer with an error (status 500)
//   ?empty=true  -> NEW: answer successfully, but with an empty list
app.use("/api", (req, res, next) => {
  const delay = Number(req.query.delay) || 0;
  const shouldFail = req.query.error === "true";
  const shouldBeEmpty = req.query.empty === "true"; // NEW

  setTimeout(() => {
    if (shouldFail) {
      res.status(500).json({ error: "Fake error on purpose" });
      return;
    }
    // NEW: status 200 (success) but nothing inside. This is the "empty" case.
    if (shouldBeEmpty) {
      res.json([]);
      return;
    }
    next(); // go on to the real route (the one that reads the JSON file)
  }, delay);
});

// Builds one GET route from a file name.
function makeRoute(name: string) {
  app.get(`/api/${name}`, async (req, res) => {
    try {
      const text = await readFile(path.join(DATA_DIR, `${name}.json`), "utf-8");
      res.json(JSON.parse(text));
    } catch (err) {
      console.error(`Could not read ${name}.json`, err);
      res.status(500).json({ error: `Could not read ${name}` });
    }
  });
}

["case", "people", "locations", "evidence", "timeline"].forEach(makeRoute);

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

// CHANGED (Exercise 7, Demo 2): we keep what app.listen() returns.
// It is Node's HTTP server object. The WebSocket server below needs it,
// because every WebSocket connection STARTS as an HTTP request on this server.
const server = app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
  console.log(`WebSocket ready on ws://localhost:${PORT}/ws`);
});

// ---------------------------------------------------------------------------
// NEW (Exercise 7, Demo 2): minimal WebSocket server
// ---------------------------------------------------------------------------
// THEORY: REST (above) = the browser asks, the server answers once, done.
// WebSocket (here)     = one connection that STAYS OPEN, both sides can send.
//
// { server, path: "/ws" } means:
//   - same port as Express (3001), no second server to start
//   - only requests to /ws are turned into WebSockets; /api/... stays normal HTTP
//
// How a connection starts (the "handshake"):
//   1. The browser sends a normal HTTP GET /ws with the header "Upgrade: websocket".
//   2. The ws library checks it and answers "101 Switching Protocols".
//   3. From now on the same TCP connection carries WebSocket messages, not HTTP.
// CHANGED (Demo 9): maxPayload = the biggest message we accept, in bytes.
// Our real messages are under 100 bytes. Anything bigger than 4 KB is refused by the
// ws library itself (connection closed with code 1009 "message too big") before our
// code ever sees it, so nobody can make the server read megabytes of junk.
const MAX_MESSAGE_BYTES = 4 * 1024;
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: MAX_MESSAGE_BYTES });

// NEW (Demo 9): the ids of all evidence that really exists in the case data.
// Read ONCE at startup from the same file the REST route /api/evidence serves.
// A Set, so "does this id exist?" is a quick lookup for every toggle.
// (Top-level await: allowed in ES modules, the server waits here before it continues.)
const evidenceList = JSON.parse(await readFile(path.join(DATA_DIR, "evidence.json"), "utf-8")) as {
  id: string;
}[];
const KNOWN_EVIDENCE_IDS: ReadonlySet<string> = new Set(evidenceList.map((ev) => ev.id));
console.log(`[ws] validation – ${KNOWN_EVIDENCE_IDS.size} known evidence ids loaded`);

// ---------------------------------------------------------------------------
// NEW (Exercise 7, Demo 5): ONE shared Workspace session
// ---------------------------------------------------------------------------
// CHANGED (Demo 5): the Demo 3 helpers (connectedNames, makeUniqueName, sendTo,
// broadcastPresence) moved into the WorkspaceSession class. This file now only
// connects WebSocket EVENTS to session METHODS; it never loops over sockets itself.
// The exercise needs one shared session, so there is exactly one object.
const session = new WorkspaceSession();

// "connection" runs ONCE for every browser tab that connects.
// `socket` = the open line to THAT one tab (each tab gets its own socket object).
wss.on("connection", (socket, request) => {
  // CHANGED (Demo 5): one call does it all. join() names the tab, sends it "welcome"
  // and the current bookmarks ("workspace-state"), and tells everyone the new names.
  const name = session.join(socket);
  console.log(`[ws] open    – ${name} connected from ${request.socket.remoteAddress}`);

  // "message" runs every time THIS tab sends something.
  // `data` arrives as raw bytes (a Buffer), so we turn it into text first.
  // isBinary = true if it was sent as binary data instead of text.
  socket.on("message", (data, isBinary) => {
    // NEW (Demo 9): our protocol is JSON text only, so binary messages are refused.
    if (isBinary) {
      console.warn(`[ws] rejected – ${name}: binary message`);
      session.sendError(socket, "Binary messages are not supported.");
      return;
    }
    const text = data.toString();
    console.log(`[ws] message – ${name} sent: ${text}`);

    // CHANGED (Demo 9): REAL validation instead of `JSON.parse(text) as ClientMessage`.
    // `as` was only a promise to TypeScript; validateClientMessage really checks:
    // valid JSON? an object? a known type? an evidenceId that exists in the case data?
    const result = validateClientMessage(text, KNOWN_EVIDENCE_IDS);
    if (!result.ok) {
      // Rejected: log it, tell ONLY the sender why, change NOTHING. The server keeps
      // running and the shared state stays clean. (No crash, no broadcast.)
      console.warn(`[ws] rejected – ${name}: ${result.error}`);
      session.sendError(socket, result.error);
      return;
    }
    const message = result.message; // from here on: a checked ClientMessage

    // The switch on `type` = the discriminated union at work. Inside each case,
    // TypeScript knows the exact shape (e.g. only "toggle-bookmark" has evidenceId).
    switch (message.type) {
      case "request-state":
        // NEW (Demo 5): answer with the complete current bookmark list, to this tab only.
        session.sendState(socket);
        console.log(`[ws] ${name} asked for the state -> sent [${session.bookmarkList()}]`);
        break;
      case "toggle-bookmark": {
        // NEW (Demo 6): update the shared set and broadcast it to every tab.
        // (Demo 9: evidenceId is known to exist here, validation already checked it.)
        const bookmarks = session.toggleBookmark(message.evidenceId);
        console.log(`[ws] ${name} toggled ${message.evidenceId} -> [${bookmarks}]`);
        break;
      }
      default: {
        // Exhaustiveness check: if protocol.ts gets a new ClientMessage type and we
        // forget a case above, `message` is not `never` here and TypeScript shows an error.
        // (Demo 9: unknown types are already rejected by validation, so this never runs.)
        const unknownMessage: never = message;
        console.warn(`[ws] ignored – unknown message type from ${name}`, unknownMessage);
      }
    }
  });

  // "close" runs when the connection ends, for any reason:
  // the tab was closed or reloaded, the client called close(), or the network died.
  // code 1000 = normal close, 1001 = "going away" (tab closed), 1006 = no close frame (dropped).
  socket.on("close", (code, reason) => {
    console.log(
      `[ws] close   – ${name}, code ${code}${reason.length ? `, reason "${reason}"` : ""}`,
    );

    // CHANGED (Demo 5): leave() removes this tab FIRST, then tells everyone who is
    // left. If this were forgotten, the name would stay in every list forever.
    session.leave(socket);
  });

  // "error" = something went wrong on this one connection (for example broken data).
  // Without this listener an error on one socket could crash the whole Node process.
  socket.on("error", (err) => {
    console.error("[ws] error   –", err.message);
  });
});

import express from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws"; // NEW (Exercise 7): WebSocket library
// NEW (Exercise 7, Demo 4): the SAME message types the browser uses (one shared file).
// "import type" = only types, removed completely when Node runs this file.
// CHANGED (Demo 5): only ClientMessage is needed here now. Everything that SENDS
// (and so uses ServerMessage) moved into WorkspaceSession.ts.
import type { ClientMessage } from "../protocol";
// NEW (Demo 5): the shared Workspace (connections + bookmarks) as one object.
// Note the ".ts" at the end: Node needs the real file name to load a local file.
import { WorkspaceSession } from "./WorkspaceSession.ts";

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
const wss = new WebSocketServer({ server, path: "/ws" });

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
  socket.on("message", (data) => {
    const text = data.toString();
    console.log(`[ws] message – ${name} sent: ${text}`);

    // NEW (Demo 4): read the text as a ClientMessage.
    // WARNING: `as ClientMessage` is only a promise to TypeScript, NOT a check.
    // Any program can connect and send anything, so in Demo 9 this becomes real
    // runtime validation (bad JSON, unknown type, unknown evidence id).
    let message: ClientMessage;
    try {
      message = JSON.parse(text) as ClientMessage;
    } catch {
      console.warn(`[ws] ignored – ${name} sent text that is not JSON`);
      return; // ignore it, never crash the server because of one bad message
    }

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
        const bookmarks = session.toggleBookmark(message.evidenceId);
        console.log(`[ws] ${name} toggled ${message.evidenceId} -> [${bookmarks}]`);
        break;
      }
      default: {
        // Exhaustiveness check: if protocol.ts gets a new ClientMessage type and we
        // forget a case above, `message` is not `never` here and TypeScript shows an error.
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

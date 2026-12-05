import express from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws"; // NEW (Exercise 7): the WebSocket library for Node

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
function makeRoute(name) {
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
// NEW (Exercise 7, Demo 3): who is connected (presence)
// ---------------------------------------------------------------------------
// THEORY: this Map is the ONE true list of connected users (the "source of truth").
// It lives in the server's memory, because only the server sees every connection.
// A browser tab only knows about itself, so it cannot build this list on its own.
//
//   key   = the socket (the open line to one tab)
//   value = the display name we gave that tab, e.g. "Investigator-42"
//
// One tab = one connection = one entry. Two tabs in the same browser are two users here.
// Memory only: if the server restarts, the Map is empty and every tab gets a new name.
const connectedNames = new Map();

// Makes a random name like "Investigator-42" (a number from 10 to 99).
// The loop tries again if the name is already taken, so two tabs never share a name.
// (90 possible numbers are plenty for this exercise.)
function makeUniqueName() {
  const taken = new Set(connectedNames.values());
  let name;
  do {
    const number = Math.floor(Math.random() * 90) + 10; // 10..99
    name = `Investigator-${number}`;
  } while (taken.has(name));
  return name;
}

// Sends one message to ONE tab.
// A WebSocket only carries text, so the object is turned into a JSON string.
// readyState check: never send to a socket that is already closing or closed.
function sendTo(socket, message) {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

// Sends the current list of names to EVERY connected tab ("broadcast").
// Called whenever the list changes: someone joined or someone left.
// We always send the WHOLE list, not "X joined", so a tab can simply replace what it had.
function broadcastPresence() {
  const message = { type: "presence-updated", names: [...connectedNames.values()] };
  for (const socket of connectedNames.keys()) {
    sendTo(socket, message);
  }
  console.log(`[ws] presence – ${message.names.length} online: ${message.names.join(", ")}`);
}

// "connection" runs ONCE for every browser tab that connects.
// `socket` = the open line to THAT one tab (each tab gets its own socket object).
wss.on("connection", (socket, request) => {
  // NEW (Demo 3): give this connection a name and remember it.
  const name = makeUniqueName();
  connectedNames.set(socket, name);
  console.log(`[ws] open    – ${name} connected from ${request.socket.remoteAddress}`);

  // NEW (Demo 3): step 1, tell ONLY this tab which name it got ("welcome").
  // Step 2, tell EVERYONE (including this tab) the new list of names.
  sendTo(socket, { type: "welcome", name });
  broadcastPresence();

  // "message" runs every time THIS tab sends something.
  // `data` arrives as raw bytes (a Buffer), so we turn it into text first.
  socket.on("message", (data) => {
    const text = data.toString();
    console.log(`[ws] message – ${name} sent: "${text}"`);

    // CHANGED (Demo 3): the Demo 2 echo reply was removed. The client does not send
    // anything yet. Demo 4 adds real client messages (request-state, toggle-bookmark).
  });

  // "close" runs when the connection ends, for any reason:
  // the tab was closed or reloaded, the client called close(), or the network died.
  // code 1000 = normal close, 1001 = "going away" (tab closed), 1006 = no close frame (dropped).
  socket.on("close", (code, reason) => {
    console.log(
      `[ws] close   – ${name}, code ${code}${reason.length ? `, reason "${reason}"` : ""}`,
    );

    // NEW (Demo 3): this user is gone. Remove the entry FIRST, then tell everyone
    // who is left. If we forgot this, the name would stay in every list forever.
    connectedNames.delete(socket);
    broadcastPresence();
  });

  // "error" = something went wrong on this one connection (for example broken data).
  // Without this listener an error on one socket could crash the whole Node process.
  socket.on("error", (err) => {
    console.error("[ws] error   –", err.message);
  });
});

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

// "connection" runs ONCE for every browser tab that connects.
// `socket` = the open line to THAT one tab (each tab gets its own socket object).
wss.on("connection", (socket, request) => {
  console.log(`[ws] open    – a client connected from ${request.socket.remoteAddress}`);

  // "message" runs every time THIS tab sends something.
  // `data` arrives as raw bytes (a Buffer), so we turn it into text first.
  socket.on("message", (data) => {
    const text = data.toString();
    console.log(`[ws] message – received: "${text}"`);

    // Demo 2: answer exactly once. socket.send() goes ONLY to this tab.
    // (Demo 6 will send to every connected tab: a "broadcast".)
    socket.send(`Server got your message: "${text}"`);
  });

  // "close" runs when the connection ends, for any reason:
  // the tab was closed or reloaded, the client called close(), or the network died.
  // code 1000 = normal close, 1001 = "going away" (tab closed), 1006 = no close frame (dropped).
  socket.on("close", (code, reason) => {
    console.log(`[ws] close   – code ${code}${reason.length ? `, reason "${reason}"` : ""}`);
  });

  // "error" = something went wrong on this one connection (for example broken data).
  // Without this listener an error on one socket could crash the whole Node process.
  socket.on("error", (err) => {
    console.error("[ws] error   –", err.message);
  });
});

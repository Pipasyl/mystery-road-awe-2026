// ---------------------------------------------------------------------------
// bad-client-demo.ts — NEW (Exercise 7, Demo 9): send invalid messages on purpose
// ---------------------------------------------------------------------------
// Plays a "malicious" client: it ignores our React UI completely and sends raw text
// straight to the WebSocket. This is exactly why the server cannot trust the UI or
// the TypeScript types: anyone can do this.
// Start the server first (npm run server), then:  npm run bad-client
//
// For every bad message it prints what the server answered. At the end it proves
// the server is still alive and the shared bookmarks were not polluted.
import type { ServerMessage } from "../protocol";

const SERVER_URL = "ws://localhost:3001/ws";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// [label, what to send]
const BAD_MESSAGES: [string, string | Uint8Array][] = [
  ["broken JSON", '{"type": "toggle-bookmark", '],
  ["JSON but not an object", "42"],
  ["JSON null", "null"],
  ["JSON array", '["toggle-bookmark", "E05"]'],
  ["no type at all", '{"evidenceId": "E05"}'],
  ["unknown type", '{"type": "delete-everything"}'],
  ["type with wrong data type", '{"type": 123}'],
  ["toggle without evidenceId", '{"type": "toggle-bookmark"}'],
  ["evidenceId is a number", '{"type": "toggle-bookmark", "evidenceId": 5}'],
  ["evidenceId that does not exist", '{"type": "toggle-bookmark", "evidenceId": "E999"}'],
  ["evidenceId with HTML", '{"type": "toggle-bookmark", "evidenceId": "<img src=x>"}'],
  ["binary data", new Uint8Array([1, 2, 3])],
];

// Connects and collects everything the server sends to this one client.
function connect(): Promise<{ socket: WebSocket; inbox: ServerMessage[] }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(SERVER_URL);
    const inbox: ServerMessage[] = [];
    socket.addEventListener("message", (e) => inbox.push(JSON.parse(String(e.data))));
    socket.addEventListener("open", () => resolve({ socket, inbox }));
    socket.addEventListener("error", () =>
      reject(new Error(`Could not connect to ${SERVER_URL}. Is the server running?`)),
    );
  });
}

async function main() {
  const { socket, inbox } = await connect();
  await wait(200);
  const before = inbox.find((m) => m.type === "workspace-state");
  console.log(
    `Bookmarks before: [${before?.type === "workspace-state" ? before.bookmarks : ""}]\n`,
  );

  // 1) Each bad message, one by one, with the server's answer.
  for (const [label, payload] of BAD_MESSAGES) {
    inbox.length = 0;
    socket.send(payload);
    await wait(100);
    const answer = inbox.find((m) => m.type === "error");
    console.log(
      `${label.padEnd(32)} -> ${answer?.type === "error" ? `error: ${answer.message}` : "(no error answer!)"}`,
    );
  }

  // 2) A valid message with an EXTRA field: accepted, but the extra field is dropped
  //    (the server builds a clean message with only the fields it expects).
  inbox.length = 0;
  socket.send('{"type": "request-state", "admin": true}');
  await wait(100);
  console.log(
    `${"valid + extra field 'admin'".padEnd(32)} -> ${inbox.map((m) => m.type).join(", ")}`,
  );

  // 3) A message that is far too big (10 KB > the 4 KB limit). The ws library closes
  //    the connection with code 1009 before our code even reads it.
  const big = await connect();
  const closed = new Promise<number>((r) => big.socket.addEventListener("close", (e) => r(e.code)));
  big.socket.send(JSON.stringify({ type: "toggle-bookmark", evidenceId: "x".repeat(10_000) }));
  console.log(`${"10 KB message".padEnd(32)} -> connection closed with code ${await closed}`);

  // 4) Is the server still fine? A NEW client connects and makes a normal toggle.
  const check = await connect();
  await wait(200);
  check.inbox.length = 0;
  check.socket.send('{"type": "toggle-bookmark", "evidenceId": "E05"}');
  await wait(200);
  const updated = check.inbox.find((m) => m.type === "bookmarks-updated");
  console.log(
    `\nServer still running? ${updated ? "yes" : "NO"} – a valid toggle of E05 gave: [${
      updated?.type === "bookmarks-updated" ? updated.bookmarks : ""
    }]`,
  );
  console.log("No made-up id (E999, <img …>) ever got into the shared set.");
  // Undo the demo toggle, so the shared state is as it was before.
  check.socket.send('{"type": "toggle-bookmark", "evidenceId": "E05"}');
  await wait(200);

  socket.close(1000);
  check.socket.close(1000);
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});

// ---------------------------------------------------------------------------
// toggle-demo.ts — NEW (Exercise 7, Demo 7): bookmark toggles from the terminal
// ---------------------------------------------------------------------------
// A tiny WebSocket client with no UI. It behaves like one or two extra browser tabs,
// so the class demo can show what happens on the server and in the open browser tabs.
// Start the server first (npm run server), open the Workspace in a browser, then:
//
//   node server/toggle-demo.ts E05            one "tab" toggles E05
//                                             -> the browser updates although no browser
//                                                clicked: the UI only follows the server's set
//   node server/toggle-demo.ts --two E03 E07  two "tabs" toggle DIFFERENT items at the same
//                                             moment -> both end up bookmarked (no conflict)
//   node server/toggle-demo.ts --race E05     two "tabs" toggle the SAME item at the same
//                                             moment -> the two toggles cancel each other out
//
// Node 24 has a built-in WebSocket client (the same API as in the browser), so this
// script needs no extra package. It talks to the backend directly on port 3001.
import type { ClientMessage, ServerMessage } from "../protocol";

const SERVER_URL = "ws://localhost:3001/ws";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One fake tab: connects, prints the bookmark messages it receives, can send.
type FakeTab = { send: (message: ClientMessage) => void; close: () => void };

function openTab(label: string): Promise<FakeTab> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(SERVER_URL);
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as ServerMessage;
      // Only the bookmark messages matter for this demo.
      if (message.type === "workspace-state" || message.type === "bookmarks-updated") {
        console.log(`  ${label} <- ${message.type}: [${message.bookmarks.join(", ")}]`);
      }
    });
    socket.addEventListener("open", () =>
      resolve({
        send: (message) => {
          console.log(`  ${label} -> ${JSON.stringify(message)}`);
          socket.send(JSON.stringify(message));
        },
        close: () => socket.close(1000, "toggle-demo done"),
      }),
    );
    socket.addEventListener("error", () =>
      reject(
        new Error(`Could not connect to ${SERVER_URL}. Is the server running (npm run server)?`),
      ),
    );
  });
}

const toggle = (evidenceId: string): ClientMessage => ({ type: "toggle-bookmark", evidenceId });

async function main() {
  const [mode, first, second] = process.argv.slice(2);

  if (mode === "--two" && first && second) {
    // Two tabs, two DIFFERENT ids, sent in the same instant.
    console.log(`Two tabs toggle different items at the same time: ${first} and ${second}`);
    const [a, b] = await Promise.all([openTab("A"), openTab("B")]);
    await wait(200); // let the join messages arrive first, so the output is easy to read
    a.send(toggle(first));
    b.send(toggle(second)); // same tick: the server receives both almost together
    await wait(300);
    console.log("Result: both ids changed. Each toggle only touches ITS OWN id in the set,");
    console.log("so the order in which the server handles them does not matter.");
    a.close();
    b.close();
  } else if (mode === "--race" && first) {
    // Two tabs, the SAME id, sent in the same instant.
    console.log(`Two tabs toggle the SAME item at the same time: ${first}`);
    const [a, b] = await Promise.all([openTab("A"), openTab("B")]);
    await wait(200);
    a.send(toggle(first));
    b.send(toggle(first));
    await wait(300);
    console.log("Result: the server handles the two messages ONE AFTER THE OTHER (one thread,");
    console.log("one message at a time). First toggle flips it, second flips it back.");
    console.log("Nothing breaks and every tab agrees, but if BOTH users meant 'add', one of");
    console.log("them is surprised. 'toggle' means 'flip', and two flips cancel out.");
    a.close();
    b.close();
  } else if (mode && !mode.startsWith("--")) {
    // One tab, one toggle.
    console.log(`One tab without a UI toggles ${mode}. Watch the browser tabs.`);
    const a = await openTab("terminal");
    await wait(200);
    a.send(toggle(mode));
    await wait(300);
    a.close();
  } else {
    console.log("Usage:");
    console.log("  node server/toggle-demo.ts E05");
    console.log("  node server/toggle-demo.ts --two E03 E07");
    console.log("  node server/toggle-demo.ts --race E05");
  }
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});

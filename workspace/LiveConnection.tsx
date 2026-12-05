import { useEffect, useState } from "react";
// NEW (Demo 4): the shared protocol. The server imports the very same file.
import type { ServerMessage } from "../protocol";

// ---------------------------------------------------------------------------
// NEW (Exercise 7, Demo 2): minimal WebSocket client
// ---------------------------------------------------------------------------
// What this component does, step by step:
//   1. When the Workspace appears, it opens ONE WebSocket to the server.
//   2. As soon as the line is open, it sends ONE text message.
//   3. The server answers ONE message, and we show it on screen.
//   4. It shows the connection status the whole time.
//   5. When the Workspace disappears, it closes the connection (cleanup).
// Every browser event (open, message, close, error) is logged to the console.
//
// CHANGED (Demo 3): steps 2 and 3 (send "hello", show the echo) were the Demo 2 test.
// Now the server speaks first: it sends this tab its name ("welcome") and then the
// list of everyone online ("presence-updated"), again whenever someone joins or leaves.

// CHANGED (Demo 4): the local PresenceMessage type from Demo 3 is gone.
// All message shapes now come from protocol.ts (ServerMessage), shared with the server.

// The 4 states the user can see.
// "failed" is not the same as "closed":
//   closed = the line WAS open and then ended
//   failed = the line NEVER opened (for example, the server is not running)
type ConnectionStatus = "connecting" | "open" | "closed" | "failed";

// Builds the address from the page's own address, so it works on any host/port.
// http page  -> ws://  (normal WebSocket)
// https page -> wss:// (encrypted WebSocket, like https)
// In development the page is on localhost:5173, and the Vite proxy forwards /ws to 3001.
function socketUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

// Text and colour for each status (the colour classes live in styles.css).
const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: "Connecting…",
  open: "Connected",
  closed: "Disconnected",
  failed: "Connection failed",
};

export function LiveConnection() {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  // NEW (Demo 3): my own name (null until the server's "welcome" arrives)
  // and the names of everyone connected right now, me included.
  const [myName, setMyName] = useState<string | null>(null);
  const [onlineNames, setOnlineNames] = useState<string[]>([]);
  // NEW (Demo 5): the shared bookmark ids, exactly as the server last sent them.
  // null = "we do not know yet" (not connected / no state received), which is
  // different from [] = "the server says: no bookmarks".
  const [serverBookmarks, setServerBookmarks] = useState<string[] | null>(null);

  // EFFECT: a WebSocket is part of the outside world (network), so it must be
  // opened in an effect, never during render. [] = run once when the component appears.
  useEffect(() => {
    // Creating the object starts the connection right away (the HTTP handshake).
    // There is no separate "connect()" call.
    const socket = new WebSocket(socketUrl());

    // Remembers whether "open" ever happened. We need it to tell
    // "closed after being open" apart from "never managed to open".
    let wasOpened = false;

    // Same idea as the AbortController fix in Exercise 6: after cleanup, this socket
    // is old. Its late events must not change the state any more.
    // (Strict Mode runs effect -> cleanup -> effect, so there IS an old socket in dev.)
    let ignore = false;

    // 1) OPEN: the handshake worked. Only now is it allowed to send.
    //    Calling send() before "open" would throw an error (the socket is still CONNECTING).
    socket.addEventListener("open", () => {
      console.log("[ws] open – connected to", socket.url);
      wasOpened = true;
      if (ignore) return;
      setStatus("open");
      // CHANGED (Demo 3): no "hello" message any more. We just wait for the server.
    });

    // 2) MESSAGE: the server sent something. event.data holds the text.
    //    Nobody asked for it at this moment: the server can push at any time.
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      console.log(`[ws] message – ${event.data}`);
      if (ignore) return;

      // CHANGED (Demo 3): the text is JSON now. Turning it back into an object can fail
      // (broken text), so it is wrapped in try/catch: one bad message must not crash the page.
      // `as ServerMessage` is a promise to TypeScript, not a check. We trust our own
      // server here; the server is the side that must really validate (Demo 9).
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch {
        console.warn("[ws] ignored a message that is not valid JSON");
        return;
      }

      // The "type" field says which kind of message it is.
      switch (message.type) {
        case "welcome":
          // Sent once, only to this tab: "this is your name".
          setMyName(message.name);
          break;
        case "presence-updated":
          // Sent to every tab when someone joins or leaves. It is always the
          // COMPLETE list, so we simply replace the old one (no adding/removing by hand).
          setOnlineNames(message.names);
          break;
        // NEW (Demo 5): the server's complete bookmark list, sent right after joining
        // (and as the answer to "request-state"). We REPLACE what we had: the server
        // is the source of truth, this tab only shows a copy.
        case "workspace-state":
          setServerBookmarks(message.bookmarks);
          break;
        // Wired up in Demo 6 (live updates after someone toggles a bookmark).
        case "bookmarks-updated":
          break;
        default: {
          // Exhaustiveness check: if a new ServerMessage type is added to protocol.ts
          // and no case handles it, TypeScript reports an error on this line.
          const unknownMessage: never = message;
          console.warn("[ws] ignored an unknown message type", unknownMessage);
        }
      }
    });

    // 3) ERROR: something went wrong. For security, the browser gives NO details here
    //    (no reason, no status code). That is why we only log it and wait for "close".
    socket.addEventListener("error", (event) => {
      console.error("[ws] error –", event);
    });

    // 4) CLOSE: always the last event, whatever the reason.
    //    event.code says why: 1000 = normal close, 1006 = dropped with no close message
    //    (server stopped, network lost, or the connection never opened).
    //    event.wasClean = true only if both sides said goodbye properly.
    socket.addEventListener("close", (event) => {
      console.log(
        `[ws] close – code ${event.code}, clean: ${event.wasClean}, reason: "${event.reason}"`,
      );
      if (ignore) return;
      setStatus(wasOpened ? "closed" : "failed");
      // NEW (Demo 3): without a connection we no longer know who is online, so we
      // clear the list instead of showing names that may be out of date.
      // The name is cleared too: after a reconnect the server hands out a new one.
      setMyName(null);
      setOnlineNames([]);
      // NEW (Demo 5): same reason: while disconnected we cannot know the shared state.
      setServerBookmarks(null);
    });

    // CLEANUP: runs when the user leaves the Workspace (and once extra in Strict Mode).
    // We close on purpose with code 1000 and a reason, so the server log shows
    // that this was a deliberate close, not a network failure.
    // Note: in dev, Strict Mode closes the first socket before it is open, so the
    // browser prints "WebSocket is closed before the connection is established".
    // That warning is expected and comes from the extra Strict Mode run.
    return () => {
      ignore = true;
      socket.close(1000, "Workspace closed");
    };
  }, []);

  return (
    <div className="live-connection">
      {/* aria-live: a screen reader announces the new text when the status changes. */}
      <p aria-live="polite">
        Live connection:{" "}
        <span className={`live-status live-status-${status}`}>{STATUS_LABEL[status]}</span>
      </p>
      {/* NEW (Demo 3): my name + everyone online. Only shown while connected. */}
      {myName && (
        <p>
          You are <strong>{myName}</strong>
        </p>
      )}
      {onlineNames.length > 0 && (
        <div>
          <span className="hint-text">Online now ({onlineNames.length}):</span>
          <ul className="presence-list">
            {/* Names are unique (the server makes sure), so the name can be the key. */}
            {onlineNames.map((name) => (
              <li key={name} className={name === myName ? "presence-me" : undefined}>
                {name}
                {name === myName && " (you)"}
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* NEW (Demo 5): what the server holds in memory right now. */}
      {serverBookmarks && (
        <p className="hint-text">
          Shared bookmarks on the server:{" "}
          {serverBookmarks.length === 0 ? "none yet" : serverBookmarks.join(", ")}
        </p>
      )}
    </div>
  );
}

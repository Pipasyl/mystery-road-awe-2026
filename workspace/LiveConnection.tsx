import { useEffect, useState } from "react";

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
  const [reply, setReply] = useState<string | null>(null);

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

      const message = "Hello from the Workspace";
      socket.send(message);
      console.log(`[ws] sent – "${message}"`);
    });

    // 2) MESSAGE: the server sent something. event.data holds the text.
    //    Nobody asked for it at this moment: the server can push at any time.
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      console.log(`[ws] message – "${event.data}"`);
      if (ignore) return;
      setReply(event.data);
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
      {reply && <p className="hint-text">Last server reply: {reply}</p>}
    </div>
  );
}

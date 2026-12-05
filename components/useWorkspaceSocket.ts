import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "../protocol";

// ---------------------------------------------------------------------------
// useWorkspaceSocket — the ONE WebSocket of this tab (Exercise 7, Demos 2–8)
// ---------------------------------------------------------------------------
// Demo 6: this code moved here from workspace/LiveConnection.tsx, because the socket is
// needed by the WHOLE app (stars are toggled on the Evidence page, the list is shown in
// the Workspace and the count on the Dashboard). BookmarkProvider calls this hook ONCE.
//
// What the hook does:
//   1. opens ONE WebSocket when the app starts, closes it when the app goes away
//   2. keeps what the server tells us in React state (status, name, names, bookmarks)
//   3. gives back send() so components can send typed ClientMessages
//   4. NEW (Demo 8): if the connection is lost, waits a moment and tries ONCE to
//      reconnect, then asks the server for the current state again
//   5. NEW (Demo 8): gives back reconnect() for a manual "Try again" button
// It does not draw anything: LiveConnection and ConnectionBanner draw the status.

// CHANGED (Demo 8): the states the user sees, named after what they MEAN for the user.
//   connecting    first connection attempt, nothing known yet
//   live          connected: bookmarks are up to date and can be changed
//   reconnecting  the connection was lost, one automatic retry is running/planned
//   disconnected  the retry failed too: we stop trying until the user clicks "Try again"
export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "disconnected";

// NEW (Demo 8): how long to wait before the automatic retry.
// Not 0: if the server just crashed or is restarting, trying again at once would
// almost surely fail too. 2 seconds is enough for a quick server restart.
const RECONNECT_DELAY_MS = 2000;

// Everything the hook gives back.
export type WorkspaceSocket = {
  status: ConnectionStatus;
  myName: string | null; // null until "welcome" arrives
  onlineNames: string[]; // everyone connected, me included
  // The shared bookmark ids as the server LAST sent them. null = never received.
  // CHANGED (Demo 8): kept after a disconnect (as "last known"), see the close handler.
  serverBookmarks: string[] | null;
  // Sends one message. Returns false if the line is not open (nothing was sent).
  send: (message: ClientMessage) => boolean;
  // NEW (Demo 8): start a fresh connection by hand (the "Try again" button).
  reconnect: () => void;
};

// http page -> ws://, https page -> wss://. In development the page is on
// localhost:5173 and the Vite proxy forwards /ws to the backend on 3001.
function socketUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

export function useWorkspaceSocket(): WorkspaceSocket {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [myName, setMyName] = useState<string | null>(null);
  const [onlineNames, setOnlineNames] = useState<string[]>([]);
  const [serverBookmarks, setServerBookmarks] = useState<string[] | null>(null);

  // NEW (Demo 8): a counter that only exists to restart the effect.
  // reconnect() adds 1 -> the effect's dependency changes -> React runs the cleanup
  // (closes everything old) and then the effect again (a brand-new connection).
  const [manualAttempt, setManualAttempt] = useState(0);

  // The CURRENT socket, for send(). A ref, not state: it is not drawn on screen,
  // and changing it must not cause a re-render. (Demo 6)
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    // NEW (Demo 8): variables shared by every connection attempt of THIS effect run.
    let stopped = false; // true after cleanup: ignore all late events, never retry
    let retryUsed = false; // the ONE automatic retry has been used
    let retryTimer: ReturnType<typeof setTimeout> | undefined; // the planned retry
    let current: WebSocket | null = null; // the socket of the latest attempt

    // NEW (Demo 8): one connection attempt. Called once at the start, and once more
    // by the retry timer. `askForState` = send "request-state" as soon as it is open.
    function connect(askForState: boolean) {
      // Creating the object starts the connection (HTTP handshake). No "connect()" call.
      const socket = new WebSocket(socketUrl());
      current = socket;
      socketRef.current = socket;

      // 1) OPEN: the handshake worked. Only from now on is send() allowed.
      socket.addEventListener("open", () => {
        console.log("[ws] open – connected to", socket.url);
        if (stopped) return;
        setStatus("live");
        // NEW (Demo 8): connected again, so a FUTURE loss gets its own automatic retry.
        retryUsed = false;

        // NEW (Demo 8): after a reconnect we must NOT assume we missed nothing.
        // While we were away, other tabs may have toggled bookmarks, or the server may
        // have restarted (memory gone -> empty set). So we ASK for the current state.
        // (The server also sends workspace-state on join; asking explicitly means the
        // client does not depend on that detail, and it is the protocol's message for it.)
        if (askForState) {
          socket.send(JSON.stringify({ type: "request-state" } satisfies ClientMessage));
          console.log("[ws] sent – request-state (after reconnect)");
        }
      });

      // 2) MESSAGE: the server pushed something (nobody asked at this moment).
      socket.addEventListener("message", (event: MessageEvent<string>) => {
        console.log(`[ws] message – ${event.data}`);
        if (stopped) return;

        // The text is JSON. Parsing can fail, so try/catch: one bad message must not
        // crash the page. `as ServerMessage` is a promise to TypeScript, not a check;
        // the server is the side that must really validate (Demo 9).
        let message: ServerMessage;
        try {
          message = JSON.parse(event.data) as ServerMessage;
        } catch {
          console.warn("[ws] ignored a message that is not valid JSON");
          return;
        }

        // The `type` field says which message it is (discriminated union, Demo 4).
        switch (message.type) {
          case "welcome":
            // Only to this tab, once per connection: "this is your name". (Demo 3)
            setMyName(message.name);
            break;
          case "presence-updated":
            // To every tab when someone joins/leaves: the COMPLETE list. (Demo 3)
            setOnlineNames(message.names);
            break;
          case "workspace-state":
            // Only to this tab: the complete bookmarks, after joining or request-state.
            // (Demo 5) After a reconnect this REPLACES the "last known" list. (Demo 8)
            setServerBookmarks(message.bookmarks);
            break;
          case "bookmarks-updated":
            // To EVERY tab after someone toggled a bookmark: the complete new set,
            // so we simply REPLACE our copy. (Demo 6)
            setServerBookmarks(message.bookmarks);
            break;
          case "error":
            // NEW (Demo 9): the server rejected something WE sent. Our own UI only sends
            // valid messages, so this should never happen in normal use; it shows up when
            // a message is crafted by hand (console, script). Logged, not shown to the user.
            console.warn(`[ws] server rejected a message: ${message.message}`);
            break;
          default: {
            // Exhaustiveness check: a new ServerMessage type without a case = compile error.
            const unknownMessage: never = message;
            console.warn("[ws] ignored an unknown message type", unknownMessage);
          }
        }
      });

      // 3) ERROR: the browser gives NO details (security). Log it and wait for "close".
      socket.addEventListener("error", (event) => {
        console.error("[ws] error –", event);
      });

      // 4) CLOSE: always the last event. 1000 = normal, 1006 = dropped / never connected.
      socket.addEventListener("close", (event) => {
        console.log(
          `[ws] close – code ${event.code}, clean: ${event.wasClean}, reason: "${event.reason}"`,
        );
        // Closed by our own cleanup (left the app, Strict Mode, manual reconnect)?
        // Then it was on purpose: no status change, no retry.
        if (stopped) return;
        if (socketRef.current === socket) socketRef.current = null;

        // Presence is unknown without a connection, and the next connection gets a new
        // name anyway, so these are cleared.
        setMyName(null);
        setOnlineNames([]);
        // CHANGED (Demo 8): serverBookmarks is NOT cleared any more. The UI keeps
        // showing the LAST KNOWN list, marked as "may be out of date". Clearing it would
        // make every star look empty, which tells the user something false
        // ("nothing is bookmarked"). The list is replaced as soon as we are live again.

        // NEW (Demo 8): ONE automatic retry, after a short delay.
        if (!retryUsed) {
          retryUsed = true;
          setStatus("reconnecting");
          console.log(`[ws] connection lost – one retry in ${RECONNECT_DELAY_MS} ms`);
          retryTimer = setTimeout(() => connect(true), RECONNECT_DELAY_MS);
        } else {
          // The retry failed too. Stop here (no endless loop hammering a dead server);
          // the user decides when to try again (button -> reconnect()).
          setStatus("disconnected");
          console.log("[ws] retry failed – disconnected, waiting for the user");
        }
      });
    }

    // Start. A manual "Try again" (manualAttempt > 0) also asks for the state.
    connect(manualAttempt > 0);

    // CLEANUP: deliberate close (1000 + reason), so the server can tell it apart from a
    // network failure. Also cancels a planned retry, so no socket opens after we left.
    // In dev, Strict Mode closes the first socket before it is open: the warning
    // "WebSocket is closed before the connection is established" is expected.
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      if (socketRef.current === current) socketRef.current = null;
      current?.close(1000, "App closed");
    };
  }, [manualAttempt]);

  // Sends one typed message (Demo 6). Not open -> nothing is sent, returns false.
  // useCallback keeps the SAME function between renders (it only reads the ref).
  const send = useCallback((message: ClientMessage): boolean => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      console.warn("[ws] not sent, the connection is not open:", message);
      return false;
    }
    socket.send(JSON.stringify(message));
    console.log("[ws] sent –", message);
    return true;
  }, []);

  // NEW (Demo 8): manual reconnect. Show "Connecting…" right away (this runs in a click
  // handler, so setting state here is fine), then restart the effect.
  const reconnect = useCallback(() => {
    setStatus("connecting");
    setManualAttempt((n) => n + 1);
  }, []);

  return { status, myName, onlineNames, serverBookmarks, send, reconnect };
}

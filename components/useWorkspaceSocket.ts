import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "../protocol";

// ---------------------------------------------------------------------------
// useWorkspaceSocket — NEW (Exercise 7, Demo 6)
// ---------------------------------------------------------------------------
// CHANGED (Demo 6): this code used to live inside workspace/LiveConnection.tsx
// (Demos 2–5). It moved into a hook because the socket is now needed by the WHOLE app:
//   - bookmarks are TOGGLED on the Evidence page (the star button on each card)
//   - bookmarks are SHOWN on the Workspace and the Dashboard
// So the socket must stay open no matter which page is visible. BookmarkProvider
// (which wraps every page, see App.tsx) calls this hook ONCE. Then there is exactly
// one connection per tab, not one per page.
//
// What the hook does:
//   1. opens ONE WebSocket when the app starts, closes it when the app goes away
//   2. keeps what the server tells us in React state (status, name, names, bookmarks)
//   3. gives back a send() function so components can send typed ClientMessages
// It does not draw anything. LiveConnection.tsx draws the status (Exercise 6 Demo 9 idea:
// logic in a hook, UI in a component).

// The 4 states the user can see.
//   closed = the line WAS open and then ended
//   failed = the line NEVER opened (for example, the server is not running)
export type ConnectionStatus = "connecting" | "open" | "closed" | "failed";

// Everything the hook gives back.
export type WorkspaceSocket = {
  status: ConnectionStatus;
  myName: string | null; // null until "welcome" arrives
  onlineNames: string[]; // everyone connected, me included
  // The shared bookmark ids as the server last sent them.
  // null = unknown (not connected yet / connection lost), [] = "server says: none".
  serverBookmarks: string[] | null;
  // Sends one message. Returns false if the line is not open (nothing was sent).
  send: (message: ClientMessage) => boolean;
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

  // NEW (Demo 6): a ref = a box that keeps a value between renders WITHOUT causing
  // a new render when it changes. send() (below) needs the CURRENT socket object,
  // but the socket is not something to draw, so it does not belong in state.
  const socketRef = useRef<WebSocket | null>(null);

  // EFFECT: a WebSocket is the outside world (network), so it is opened in an effect,
  // never during render. [] = once when the app starts, cleanup when it goes away.
  useEffect(() => {
    // Creating the object starts the connection (HTTP handshake). No "connect()" call.
    const socket = new WebSocket(socketUrl());
    socketRef.current = socket;

    // true once "open" happened: tells "closed after being open" from "never opened".
    let wasOpened = false;

    // After cleanup this socket is old; its late events must not change state.
    // (Strict Mode runs effect -> cleanup -> effect in dev, so there IS an old socket.)
    // Same idea as the AbortController fix in Exercise 6.
    let ignore = false;

    // 1) OPEN: the handshake worked. Only from now on is send() allowed.
    socket.addEventListener("open", () => {
      console.log("[ws] open – connected to", socket.url);
      wasOpened = true;
      if (ignore) return;
      setStatus("open");
    });

    // 2) MESSAGE: the server pushed something (nobody asked at this moment).
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      console.log(`[ws] message – ${event.data}`);
      if (ignore) return;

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
          // Only to this tab, once: "this is your name". (Demo 3)
          setMyName(message.name);
          break;
        case "presence-updated":
          // To every tab when someone joins/leaves: the COMPLETE list. (Demo 3)
          setOnlineNames(message.names);
          break;
        case "workspace-state":
          // Only to this tab: the complete bookmarks, after joining or request-state. (Demo 5)
          setServerBookmarks(message.bookmarks);
          break;
        case "bookmarks-updated":
          // NEW (Demo 6): to EVERY tab after someone toggled a bookmark (also to the tab
          // that clicked). It is the complete new set, so we simply REPLACE our copy.
          // React then re-renders every component that reads the bookmarks:
          // the star on the Evidence card, the Workspace list, the Dashboard count.
          setServerBookmarks(message.bookmarks);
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
      if (ignore) return;
      setStatus(wasOpened ? "closed" : "failed");
      // Without a connection we cannot know the shared state any more, so we forget it
      // instead of showing data that may be out of date. A reconnect brings a new name.
      setMyName(null);
      setOnlineNames([]);
      setServerBookmarks(null);
    });

    // CLEANUP: deliberate close (1000 + reason), so the server can tell it apart from
    // a network failure. In dev, Strict Mode closes the first socket before it is open:
    // the warning "WebSocket is closed before the connection is established" is expected.
    return () => {
      ignore = true;
      if (socketRef.current === socket) socketRef.current = null;
      socket.close(1000, "App closed");
    };
  }, []);

  // NEW (Demo 6): send one typed message to the server.
  // `message: ClientMessage` = only messages from protocol.ts are accepted.
  // If the line is not open (connecting, lost), we do NOT send and return false,
  // so the caller knows the click had no effect (Demo 8 will show this to the user).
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

  return { status, myName, onlineNames, serverBookmarks, send };
}

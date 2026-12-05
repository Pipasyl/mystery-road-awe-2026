import { useBookmarks } from "../components/BookmarkContext";
import type { ConnectionStatus } from "../components/useWorkspaceSocket";

// ---------------------------------------------------------------------------
// LiveConnection — shows the WebSocket status and who is online (Exercise 7)
// ---------------------------------------------------------------------------
// CHANGED (Demo 6): this component USED to open the WebSocket itself (Demos 2–5).
// That code moved to components/useWorkspaceSocket.ts, called once by BookmarkProvider,
// so the connection stays open on EVERY page (bookmarks are toggled on the Evidence page).
// Now this is a purely presentational component: it reads the connection info from
// Context and draws it. No effect, no socket, no state of its own.

// Text for each status (the colour classes live in styles.css).
// CHANGED (Demo 8): the four states the exercise asks for, in words for the user.
// The warning text and the "Try again" button are in ConnectionBanner (shown on every page).
const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: "Connecting…",
  live: "Live",
  reconnecting: "Reconnecting…",
  disconnected: "Disconnected",
};

export function LiveConnection() {
  const { live } = useBookmarks();
  const { status, myName, onlineNames } = live;

  return (
    <div className="live-connection">
      {/* aria-live: a screen reader announces the new text when the status changes. */}
      <p aria-live="polite">
        Live connection:{" "}
        <span className={`live-status live-status-${status}`}>{STATUS_LABEL[status]}</span>
      </p>
      {/* My name + everyone online (Demo 3). Only shown while connected. */}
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
      {/* CHANGED (Demo 6): the "Shared bookmarks on the server" line from Demo 5 is gone.
          The "Bookmarked Evidence" list below now comes straight from the server's set. */}
    </div>
  );
}

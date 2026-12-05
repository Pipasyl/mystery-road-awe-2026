import { type ReactNode } from "react";
import { BookmarkContext } from "./BookmarkContext";
import { useWorkspaceSocket } from "./useWorkspaceSocket";

// The Provider gives every page the bookmarks (see App.tsx: it wraps all routes).
//
// Exercise 7, Demo 6: the bookmarks are SHARED between tabs.
// The SERVER owns the list (WorkspaceSession.ts). This Provider only
//   - shows the server's latest list   (bookmarkedIds)
//   - asks the server to change it      (toggleBookmark sends a message)
// Demo 8 adds: what to do while the connection is down.
export function BookmarkProvider({ children }: { children: ReactNode }) {
  // ONE WebSocket for the whole tab, opened once when the app starts.
  const { status, myName, onlineNames, serverBookmarks, send, reconnect } = useWorkspaceSocket();

  // DERIVED value (calculated during render, no extra state): the list every page shows
  // is the server's latest list. `?? []` = nothing yet (before the first state arrived).
  const bookmarkedIds = serverBookmarks ?? [];

  // NEW (Demo 8): two more DERIVED values from the status.
  // Changing bookmarks only makes sense while live: offline, the server cannot hear us.
  const canToggle = status === "live";
  // Offline but still showing a list -> that list is the LAST KNOWN one, maybe old.
  const bookmarksMayBeOutdated = !canToggle && serverBookmarks !== null;

  // NOT optimistic on purpose (Demo 6): we do NOT change bookmarkedIds here.
  // The click only sends { type: "toggle-bookmark" }. The star changes when the
  // server's "bookmarks-updated" comes back (to this tab AND every other tab).
  //
  // NEW (Demo 8): handled DELIBERATELY while offline. We do not queue the click to
  // send it later: after a reconnect the state may have changed (someone else may have
  // toggled the same item), so replaying an old "flip" could undo their change.
  // Instead the star buttons are disabled (canToggle) and this guard is a second safety net.
  function toggleBookmark(evidenceId: string) {
    if (!canToggle) {
      console.warn(`[ws] bookmark click on ${evidenceId} ignored: not live (${status})`);
      return;
    }
    send({ type: "toggle-bookmark", evidenceId });
  }

  return (
    <BookmarkContext.Provider
      value={{
        bookmarkedIds,
        toggleBookmark,
        live: { status, myName, onlineNames, reconnect },
        canToggle,
        bookmarksMayBeOutdated,
      }}
    >
      {children}
    </BookmarkContext.Provider>
  );
}

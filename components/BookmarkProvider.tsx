import { type ReactNode } from "react";
import { BookmarkContext } from "./BookmarkContext";
import { useWorkspaceSocket } from "./useWorkspaceSocket";

// The Provider gives every page the bookmarks (see App.tsx: it wraps all routes).
//
// CHANGED (Exercise 7, Demo 6): the bookmarks are SHARED between tabs now.
// Before: useState + localStorage. This tab owned the list and changed it itself.
// Now:    the SERVER owns the list (WorkspaceSession.ts). This Provider only
//         - shows the server's latest list   (bookmarkedIds)
//         - asks the server to change it      (toggleBookmark sends a message)
// The old imports (toggleId, getBookmarks, saveBookmarksToStorage) are gone:
// this tab no longer calculates or stores the list on its own.
export function BookmarkProvider({ children }: { children: ReactNode }) {
  // ONE WebSocket for the whole tab, opened once when the app starts.
  const { status, myName, onlineNames, serverBookmarks, send } = useWorkspaceSocket();

  // DERIVED value (calculated during render, no extra state): the list every page shows
  // is simply the server's list. `?? []` = nothing bookmarked while it is still unknown
  // (connecting or disconnected).
  const bookmarkedIds = serverBookmarks ?? [];

  // NOT optimistic on purpose: we do NOT change bookmarkedIds here.
  // The click only sends { type: "toggle-bookmark" }. The star changes when the
  // server's "bookmarks-updated" comes back (to this tab AND every other tab).
  // So every tab shows exactly what the server holds. On localhost the round trip
  // takes a few milliseconds, which feels instant.
  function toggleBookmark(evidenceId: string) {
    send({ type: "toggle-bookmark", evidenceId });
  }

  return (
    <BookmarkContext.Provider
      value={{ bookmarkedIds, toggleBookmark, live: { status, myName, onlineNames } }}
    >
      {children}
    </BookmarkContext.Provider>
  );
}

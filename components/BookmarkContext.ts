import { createContext, useContext } from "react";
import type { WorkspaceSocket } from "./useWorkspaceSocket";

// What every component below the Provider can read.
// The first two fields are UNCHANGED since Exercise 5, so EvidenceCard, WorkspacePage
// and DashboardPage did not need any change for Exercise 7: only what is BEHIND them changed.
export type BookmarkContextValue = {
  bookmarkedIds: string[]; // the one list of bookmarked evidence ids (CHANGED: from the server)
  toggleBookmark: (evidenceId: string) => void; // the one function that changes it (CHANGED: sends a message)
  // NEW (Exercise 7, Demo 6): connection info for the status display (LiveConnection).
  // CHANGED (Demo 8): + reconnect, for the "Try again" button.
  live: Pick<WorkspaceSocket, "status" | "myName" | "onlineNames" | "reconnect">;
  // NEW (Demo 8): true only while "live". The star buttons use it to switch themselves off,
  // so a click while offline is refused visibly instead of silently doing nothing.
  canToggle: boolean;
  // NEW (Demo 8): true while NOT live but a list is shown: the bookmarks shown are the
  // last ones the server sent, and other tabs may have changed them since.
  bookmarksMayBeOutdated: boolean;
};

// The Context itself. null = "no Provider above me" (a mistake we want to catch).
export const BookmarkContext = createContext<BookmarkContextValue | null>(null);

// Hook = the short way to read the Context. Components call useBookmarks().
export function useBookmarks(): BookmarkContextValue {
  const value = useContext(BookmarkContext);
  if (value === null) {
    throw new Error("useBookmarks must be used inside <BookmarkProvider>");
  }
  return value;
}

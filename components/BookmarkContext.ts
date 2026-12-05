import { createContext, useContext } from "react";
import type { WorkspaceSocket } from "./useWorkspaceSocket";

// What every component below the Provider can read.
// The first two fields are UNCHANGED since Exercise 5, so EvidenceCard, WorkspacePage
// and DashboardPage did not need any change for Exercise 7: only what is BEHIND them changed.
export type BookmarkContextValue = {
  bookmarkedIds: string[]; // the one list of bookmarked evidence ids (CHANGED: from the server)
  toggleBookmark: (evidenceId: string) => void; // the one function that changes it (CHANGED: sends a message)
  // NEW (Exercise 7, Demo 6): connection info for the status display (LiveConnection).
  live: Pick<WorkspaceSocket, "status" | "myName" | "onlineNames">;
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

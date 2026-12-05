import { getEvidence } from "../backendApi"; // NEW: the API layer
import { useBookmarks } from "../components/BookmarkContext";
import { useFetch } from "../components/useFetch"; // NEW: replaces useState + useEffect
import ViewSection from "../components/ViewSection";
import { HypothesisForm } from "./HypothesisForm";
import { LiveConnection } from "./LiveConnection"; // NEW (Exercise 7, Demo 2)
import type { Note } from "./Note";

type WorkspacePageProps = {
  notes: Note[];
};

export function WorkspacePage({ notes }: WorkspacePageProps) {
  const { bookmarkedIds } = useBookmarks();

  // CHANGED: one hook call replaces the state box and the effect.
  // `?? []` = an empty list until the answer arrives, like before.
  const { data } = useFetch(getEvidence);
  const evidence = data ?? [];

  // Bookmarked items = full evidence list filtered by the bookmark ids
  const bookmarkedEvidence = evidence.filter((ev) => bookmarkedIds.includes(ev.id));

  return (
    <ViewSection title="Investigator Workspace">
      {/* NEW (Exercise 7, Demo 2): opens the WebSocket and shows its status. */}
      <LiveConnection />
      <div className="workspace-grid">
        <div className="workspace-col">
          <h3>Bookmarked Evidence</h3>
          <div className="bookmarks-list">
            {bookmarkedEvidence.length === 0 ? (
              <p>No bookmarked evidence yet.</p>
            ) : (
              bookmarkedEvidence.map((ev) => (
                <div key={ev.id}>
                  {ev.id} · {ev.title}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="workspace-col">
          <h3>Personal Notes</h3>
          <p className="hint-text">Notes are added with the form on each evidence card.</p>
          {/* The notes list is drawn straight from the `notes` prop */}
          <div className="notes-list">
            {notes.length === 0 ? (
              <p>No notes yet.</p>
            ) : (
              notes.map((note) => (
                <div key={note.id}>
                  {note.evidenceId} · {note.text}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <HypothesisForm />
    </ViewSection>
  );
}

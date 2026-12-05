import { useState } from "react";
import { useBookmarks } from "../components/BookmarkContext"; // NEW
import type { Evidence } from "../types";
import { formatDate, getStatusBadgeClass, getRelevanceBadgeClass } from "../utils";

// Props = the inputs this component receives, like function arguments.
// CHANGED: isBookmarked and onToggleBookmark are gone, the card reads them from Context.
type EvidenceCardProps = {
  ev: Evidence;
  onAddNote: (evidenceId: string, text: string) => void;
};

export function EvidenceCard({ ev, onAddNote }: EvidenceCardProps) {
  // NEW: read the bookmark list and the toggle function straight from Context.
  // CHANGED (Exercise 7, Demo 8): + canToggle (false while the live connection is down).
  const { bookmarkedIds, toggleBookmark, canToggle } = useBookmarks();
  const isBookmarked = bookmarkedIds.includes(ev.id);

  // Local state: the text being typed is only needed by THIS card.
  const [noteText, setNoteText] = useState("");

  // Runs when the form is submitted (button click or Enter key).
  function handleSubmit(event: React.FormEvent) {
    event.preventDefault(); // stops the browser from reloading the page
    const text = noteText.trim();
    if (text === "") return; // ignore empty notes
    onAddNote(ev.id, text); // announce to App: "add this note to this evidence"
    setNoteText(""); // clear the box
  }

  return (
    <div className="evidence-card">
      <button
        type="button"
        onClick={() => toggleBookmark(ev.id)}
        className={"bookmark-btn " + (isBookmarked ? "active" : "")}
        aria-label={"Toggle bookmark for " + ev.title}
        // NEW (Demo 8): offline, the button is switched off (greyed, not clickable) and the
        // tooltip says why. The star still shows the last known state.
        disabled={!canToggle}
        title={canToggle ? undefined : "Bookmarks can't be changed while disconnected"}
      >
        <span className="bookmark-icon">{isBookmarked ? "★" : "☆"}</span>
      </button>
      <h3>{ev.title}</h3>
      <div className="evidence-meta">
        {ev.id} &middot; {ev.type} &middot; {formatDate(ev.timestamp)}
      </div>
      <div className="evidence-summary">{ev.summary}</div>
      {ev.tags.includes("critical") && <span className="badge badge-critical">Critical</span>}
      <span className={"badge " + getStatusBadgeClass(ev.status)}>{ev.status}</span>
      <span className={"badge " + getRelevanceBadgeClass(ev.relevance)}>{ev.relevance}</span>
      <div>
        {ev.tags.map((tag) => (
          <span key={tag} className="tag-chip">
            {tag}
          </span>
        ))}
      </div>
      {/* Note form. The input is controlled: its value always comes from noteText. */}
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="Add a private note..."
          aria-label={"Note for " + ev.title}
        />
        <button type="submit">Add note</button>
      </form>
    </div>
  );
}

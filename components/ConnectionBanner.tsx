import { useBookmarks } from "./BookmarkContext";

// ---------------------------------------------------------------------------
// ConnectionBanner — NEW (Exercise 7, Demo 8)
// ---------------------------------------------------------------------------
// A warning strip at the top of EVERY page (App.tsx puts it above the routes) while
// the live connection is down. Why on every page and not only in the Workspace:
// the star buttons are on the Evidence page, so the user must see THERE why they
// are switched off.
//
// What it shows:
//   live / connecting -> nothing (connecting at start is normal and short)
//   reconnecting      -> "Connection lost. Reconnecting…" (the automatic retry runs)
//   disconnected      -> "Disconnected." + a "Try again" button (the retry failed)
// In both warning states it also says what that means for the user:
// bookmarks can't be changed right now, and the list shown may be out of date.
export function ConnectionBanner() {
  const { live, bookmarksMayBeOutdated } = useBookmarks();
  const { status, reconnect } = live;

  if (status === "live" || status === "connecting") return null;

  return (
    // role="status": screen readers announce the text when it appears or changes.
    <div className={`connection-banner connection-banner-${status}`} role="status">
      <strong>
        {status === "reconnecting" ? "Connection lost. Reconnecting…" : "Disconnected."}
      </strong>{" "}
      Bookmarks can't be changed right now
      {bookmarksMayBeOutdated && ", and the ones shown may be out of date"}.
      {/* Only after the automatic retry failed: the user decides when to try again. */}
      {status === "disconnected" && (
        <button type="button" className="connection-retry" onClick={reconnect}>
          Try again
        </button>
      )}
    </div>
  );
}

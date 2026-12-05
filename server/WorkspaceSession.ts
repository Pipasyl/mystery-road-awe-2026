import type { WebSocket } from "ws";
import type { ServerMessage } from "../protocol";

// ---------------------------------------------------------------------------
// WorkspaceSession — NEW (Exercise 7, Demo 5)
// ---------------------------------------------------------------------------
// THEORY: one "session" = one shared Workspace that several tabs look at together.
// Everything that belongs to that shared Workspace lives INSIDE this one object:
//
//   connections  who is connected        (Map: socket -> display name)  [Demo 3]
//   bookmarks    the shared bookmark ids (Set of evidence ids)          [Demo 5]
//
// The connection handlers in index.ts never loop over sockets themselves. They only
// call a few clear methods (join, leave, sendState). Sending and broadcasting is
// written ONCE, here. Benefits:
//   - no copy-pasted "for (const socket of ...)" loops spread over the message handlers
//   - easy to read: "session.join(socket)" says what happens, not how
//   - two isolated sessions later = two objects (new WorkspaceSession() twice)
//
// MEMORY ONLY: these values live in the running Node process. If the server stops
// or restarts, they are gone: bookmarks reset to empty and every tab gets a new name.
// That is acceptable for this exercise (no database on purpose).
export class WorkspaceSession {
  // CHANGED (Demo 5): moved here from index.ts (was the global `connectedNames` Map).
  // `private` = only code inside this class may touch it. index.ts cannot change it
  // by accident, it has to go through the methods below.
  private connections = new Map<WebSocket, string>();

  // NEW (Demo 5): the shared bookmark ids. This is the SOURCE OF TRUTH for bookmarks:
  // every tab shows a copy of this, and only the server changes it (Demo 6).
  // A Set fits perfectly: an evidence id is either IN the set or NOT. It can never be
  // in it twice, so "bookmark twice" cannot create duplicates.
  private bookmarks = new Set<string>();

  // --- public methods: what index.ts is allowed to ask for -------------------

  // A new tab connected. Gives it a name and brings it up to date. Returns the name
  // (index.ts uses it in its log lines).
  // Order matters:
  //   1. remember the connection
  //   2. "welcome"         -> ONLY this tab: your name
  //   3. "workspace-state" -> ONLY this tab: the bookmarks as they are RIGHT NOW
  //   4. "presence-updated"-> EVERY tab: the new list of names (this tab included)
  join(socket: WebSocket): string {
    const name = this.makeUniqueName();
    this.connections.set(socket, name);

    this.sendTo(socket, { type: "welcome", name });
    this.sendState(socket); // NEW (Demo 5): a late joiner sees what others bookmarked
    this.broadcastPresence();
    return name;
  }

  // A tab disconnected (closed, reloaded, network lost).
  // Remove it FIRST, then tell everyone who is left. The bookmarks are NOT touched:
  // they belong to the shared Workspace, not to the person who leaves.
  leave(socket: WebSocket): void {
    this.connections.delete(socket);
    this.broadcastPresence();
  }

  // NEW (Demo 5): sends the complete current bookmark list to ONE tab.
  // Used on join (above) and when a tab sends { type: "request-state" }.
  sendState(socket: WebSocket): void {
    this.sendTo(socket, { type: "workspace-state", bookmarks: this.bookmarkList() });
  }

  // NEW (Demo 6): one tab clicked a bookmark button.
  // Step 1: change the ONE true set on the server:
  //         id already in the set -> remove it, not in the set -> add it.
  // Step 2: send the COMPLETE new set to EVERY tab, the sender included.
  //         Every tab replaces its copy, so all tabs end up showing the same list.
  // Returns the new list (index.ts uses it for the log line).
  // CHANGED (Demo 9): evidenceId is already checked when it gets here (it exists in
  // the case data), see validateMessage.ts. This class trusts its caller, index.ts.
  toggleBookmark(evidenceId: string): string[] {
    if (this.bookmarks.has(evidenceId)) {
      this.bookmarks.delete(evidenceId);
    } else {
      this.bookmarks.add(evidenceId);
    }

    const bookmarks = this.bookmarkList();
    this.broadcast({ type: "bookmarks-updated", bookmarks }); // the ONE broadcast loop
    return bookmarks;
  }

  // NEW (Demo 9): tells ONE tab that its message was rejected, and why.
  // Only the sender gets it: the other tabs have nothing to do with a bad message.
  sendError(socket: WebSocket, reason: string): void {
    this.sendTo(socket, { type: "error", message: reason });
  }

  // Read-only copy of the bookmark ids, for messages and logs.
  // [...set] makes a NEW array, so nobody outside can change the Set through it.
  bookmarkList(): string[] {
    return [...this.bookmarks];
  }

  // --- private helpers: only used inside this class -------------------------

  // Sends one message to ONE tab (unchanged from Demo 3/4, moved here).
  // A WebSocket only carries text -> JSON.stringify. Never send to a closing socket.
  private sendTo(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === socket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  // NEW (Demo 5): the ONE broadcast loop of the whole server.
  // Sends the same message to every tab in this session. Demo 6 reuses it for
  // "bookmarks-updated", so there will still be only this one loop.
  private broadcast(message: ServerMessage): void {
    for (const socket of this.connections.keys()) {
      this.sendTo(socket, message);
    }
  }

  // Tells every tab the complete list of names (Demo 3, now uses broadcast()).
  private broadcastPresence(): void {
    const names = [...this.connections.values()];
    this.broadcast({ type: "presence-updated", names });
    console.log(`[ws] presence – ${names.length} online: ${names.join(", ")}`);
  }

  // Random "Investigator-NN" that nobody in this session uses yet (Demo 3, moved here).
  private makeUniqueName(): string {
    const taken = new Set(this.connections.values());
    let name: string;
    do {
      const number = Math.floor(Math.random() * 90) + 10; // 10..99
      name = `Investigator-${number}`;
    } while (taken.has(name));
    return name;
  }
}

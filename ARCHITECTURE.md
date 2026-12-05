# Architecture (React part, Exercise 4)

## Folder structure

```
dashboard/          DashboardPage
people-locations/   PeoplePage, PeopleList, PeopleGrid, PersonCard,
                    LocationsList, LocationCard
timeline/           TimelinePage, TimelineList, TimelineEventCard,
                    CertaintyBadge
shell/              Header (logo, title, main navigation)
components/         ViewSection, EmptyState, UI (Badge, Button, StatCard),
                    KeyDemo (presentation demo, not used by the app)
(root)              App.tsx, react-main.tsx (entry points)
                    state.ts, api.ts, types.ts, utils.ts (shared logic)
                    views.ts, main.ts (old vanilla app, shrinks over time)
```

## Rule: shared versus feature-local

- A file used by **one** feature lives in that feature's folder.
  Example: `PersonCard` is only used by People & Locations, so it lives in
  `people-locations/`.
- A file used by **two or more** features lives in `components/`.
  Example: `EmptyState` is used by the people, locations and timeline lists,
  so it lives in `components/`.
- A feature folder holds its page component (feature), its list components
  and its small presentational components.

## Rule: presentational versus feature components

- **Presentational:** only draws the props it receives (`PersonCard`,
  `PeopleGrid`).
- **Feature:** reads data from `state.ts` or calculates something, then hands
  the result down (`PeopleList`, `TimelinePage`).

## Routes (HashRouter, addresses look like `react.html#/timeline`)

| Address                     | Component                                   |
| --------------------------- | ------------------------------------------- |
| `#/`                        | DashboardPage                               |
| `#/team`                    | redirects to `#/team/people`                |
| `#/team/people`             | PeoplePage (frame) + PeopleTab              |
| `#/team/locations`          | PeoplePage (frame) + LocationsTab           |
| `#/team/people/:personId`   | PeoplePage (frame) + PersonDetail           |
| `#/timeline?person=<id>`    | TimelinePage (query param = initial filter) |
| `#/evidence`, `#/workspace` | stubs (Exercise 5)                          |
| anything else               | NotFoundPage                                |

- HashRouter is used because the React app starts from `react.html`. The part
  after `#` never goes to the server, so reload and bookmarks work.
- `/team` is a parent route. `PeoplePage` draws the title and the tabs, and
  an `<Outlet />` shows the matching child route.

## Files added for routing

- `people-locations/PeopleLocationsTabs.tsx`: the two tabs (NavLink).
- `people-locations/PersonDetail.tsx`: reads `:personId` with `useParams`.
- `people-locations/evidenceCount.ts`: counting rule shared by the list and
  the detail page.
- `timeline/TimelineFilters.tsx`: filter dropdowns, visually complete but not
  wired (no state, Exercise 5).

## Render vs. effect (Exercise 6, Demo 1)

- **Render** (the body of a component function): only works out what to show from props and state.
  Same input gives the same output. It never changes anything outside the function.
  React may call it more than once (state changes, Strict Mode), so it must be safe to repeat.
- **Effect** (`useEffect`): everything that touches the outside world — storage, timers,
  network, the page title. It runs after the screen is drawn.
- **Derived values** (like the filtered evidence list) are calculated in render, not in an effect,
  because they only read data and build something new.

## Data flow: locations, from file to screen

```
public/data/locations.json          the data, a plain file
        │  readFile + JSON.parse
        ▼
server/index.ts                     GET /api/locations (also ?delay, ?error, ?empty)
        │  http://localhost:3001
        ▼
vite.config.ts proxy                "/api/" is forwarded, so the browser sees one origin
        │  /api/locations
        ▼
backendApi.ts  getLocations         fetch + res.ok check, knows the URL, nothing else
        │  Promise<CaseLocation[]>
        ▼
components/useFetch.ts              state { data, status }, effect, AbortController cleanup
        │  { data: locations, status }
        ▼
people-locations/LocationsTab.tsx   UI only: loading, error, empty or the list
        │  locations
        ▼
LocationsList  ->  screen           the 6 location cards
```

## UX decision: loading, error and empty are three different screens

- **Loading:** one plain line, "Loading locations…". The data is small and local, so a spinner or
  skeleton would be more code than the wait is worth. The text still says what is loading.
- **Error:** red, bold, with `role="alert"` so a screen reader announces it. It says what failed
  and what to do ("Please try again"), and it is never mixed up with an empty list.
- **Empty:** a neutral grey box, "No locations to show." An empty answer is a valid result, not
  a failure, so it must not look like an error.
- **One thing I would do differently:** add a "Try again" button to the error screen. Today the
  user has to reload the whole page, and the message does not say why it failed.

## HTTP request-response vs. WebSocket (Exercise 7, Demo 1)

Example from Exercise 6: `getLocations()` in `backendApi.ts` calls `fetch("/api/locations")`.
Example for Exercise 7: the Workspace opens one WebSocket to share bookmarks between tabs.

|                                          | `fetch()` (Exercise 6)                                                                                                     | WebSocket (Exercise 7)                                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Who can send data**                    | Only the browser starts. It sends a request, the server answers once. The server can never speak first.                    | Both sides, at any time. The browser sends `toggle-bookmark`, the server pushes `bookmarks-updated` without being asked. |
| **How long the connection lives**        | One request and one answer, then it is done (the TCP socket may be reused by the browser, but the conversation is over).   | It opens once (HTTP handshake, then "upgrade") and stays open until one side closes it or the network drops.             |
| **How the client learns about a change** | It does not, unless it asks again: reload, refetch, or polling every few seconds. Until then the screen can show old data. | The server pushes a message the moment the change happens. The client only listens (`onmessage`) and updates state.      |
| **Message format**                       | HTTP method, URL, headers, status code (200, 500…) and a body.                                                             | Plain text frames with no status code. We define our own JSON messages with a `type` field (Demo 4).                     |
| **When it fits**                         | Case data that does not change while you look at it: case, people, locations, evidence, timeline.                          | Shared state that other people change while you look at it: bookmarks and presence in the Workspace.                     |

**In one sentence:** `fetch()` is "ask and wait for one answer"; a WebSocket is "an open phone
line where either side can talk whenever it wants".

### Step by step: one `fetch()` request (Exercise 6, locations)

```
Browser (LocationsTab)                         Server (server/index.ts, port 3001)
   │ 1. useFetch runs its effect
   │ 2. getLocations() calls fetch("/api/locations")
   │ ── GET /api/locations ──────────────────────────▶ 3. Express finds the route,
   │                                                     reads locations.json
   │ ◀──────────────────── 200 OK + JSON body ──────── 4. res.json(...) sends ONE answer
   │ 5. res.ok is checked, res.json() parses the body
   │ 6. setState -> React draws the 6 cards
   ▼ 7. The exchange is over. If someone changes the data on the
        server now, this browser does not know until it asks again.
```

1. **The browser always starts.** Nothing happens until our code calls `fetch()`.
2. **One question, one answer.** The server answers exactly once, with a status code (200, 500…).
3. **Then it ends.** The server keeps no "open line" to this tab, so it has no way to say
   "something changed". The browser has to ask again: reload, refetch, or polling (asking every
   few seconds, usually getting "nothing new").

### Step by step: one WebSocket connection (Exercise 7, bookmarks)

```
Browser tab A                                  Server (ws, same Node process)
   │ 1. new WebSocket("ws://…/ws")
   │ ── HTTP GET + "Upgrade: websocket" ─────────────▶ 2. Server agrees
   │ ◀──────────── 101 Switching Protocols ─────────── (the HTTP part is finished)
   │ 3. "open" event: the line stays OPEN from now on
   │
   │ ◀──────────── { type: "workspace-state" } ─────── 4. Server sends first, without being asked
   │
   │ ── { type: "toggle-bookmark", evidenceId } ─────▶ 5. Server updates its bookmark set
   │ ◀──────────── { type: "bookmarks-updated" } ───── 6. Server pushes to EVERY open tab
   │                                                     (tab B gets it too, with no reload)
   │        … the line stays open, either side can talk at any time …
   ▼ 7. "close" event: tab closed, server stopped, or network lost
```

1. **It starts as HTTP.** The first request is a normal HTTP GET with an `Upgrade` header. The
   server answers `101 Switching Protocols`. From then on the same TCP connection carries
   WebSocket frames, not HTTP.
2. **It stays open.** One connection lives as long as the tab is open (or until a close/error).
3. **Both sides can talk.** The browser sends messages with `socket.send(...)`. The server can
   send at any moment, and the browser receives them in `onmessage`.
4. **The client learns about changes by listening.** When tab A toggles a bookmark, the server
   pushes the new set to tab A and tab B. Nobody has to ask "anything new?".
5. **No status codes.** A WebSocket message is plain text. That is why Demo 4 adds our own
   `type` field to say what each message means.

## Minimal WebSocket lifecycle (Exercise 7, Demo 2)

**Run it:** terminal 1 `npm run server` (REST + WebSocket on port 3001), terminal 2
`npm run dev`, then open the Workspace. Open DevTools: Console for the `[ws]` logs, Network → WS →
`ws` → Messages for the frames.

| File                           | Role                                                                   |
| ------------------------------ | ---------------------------------------------------------------------- |
| `server/index.ts`              | `WebSocketServer` on the same HTTP server as Express, path `/ws`       |
| `vite.config.ts`               | proxy `/ws` to port 3001 with `ws: true` (one origin, like `/api`)     |
| `workspace/LiveConnection.tsx` | opens the socket in an effect, sends one message, shows status + reply |

| Event     | Browser (`LiveConnection`)                   | Server (`server/index.ts`)              |
| --------- | -------------------------------------------- | --------------------------------------- |
| `open`    | status "Connected", now allowed to `send()`  | `connection`: a new socket for this tab |
| `message` | shows the server reply                       | logs the text and answers once          |
| `error`   | logged only, the browser gives no details    | logged, keeps the process alive         |
| `close`   | "Disconnected" if it was open, else "failed" | logs the close code and reason          |

Close codes seen while testing: **1000** = deliberate close (cleanup or client `close()`),
**1001** = tab closed or reloaded, **1006** = no close message at all (server stopped, network lost
or never connected).

## Client identity and presence (Exercise 7, Demo 3)

- **Where the list lives:** `connectedNames`, a `Map` in `server/index.ts` (socket → name). Only the
  server sees every connection, so only the server can know who is online. Each tab shows a copy.
- **Join:** the server picks a unique `Investigator-NN`, stores it, sends `welcome` to that tab
  only, then broadcasts `presence-updated` (the complete list) to every tab.
- **Leave:** on `close` the server deletes the entry first, then broadcasts the shorter list.
- **Client:** `welcome` sets "You are …"; `presence-updated` replaces the whole list. On its own
  `close` the tab clears both, because a list it can no longer update would be stale.

```
Tab A connects     server: A ─▶ welcome "Investigator-13"     all: ["13"]
Tab B connects     server: B ─▶ welcome "Investigator-25"     all: ["13", "25"]
Tab B closes       server: deletes B                          all: ["13"]
```

## Typed message protocol (Exercise 7, Demo 4)

- **One file, two users:** `protocol.ts` (project root) holds `ClientMessage` and `ServerMessage`.
  `workspace/LiveConnection.tsx` and `server/index.ts` both use `import type` from it.
- **Why the server became `.ts`:** to import the same types. Node 24 runs `.ts` by stripping the
  types (no build step): `npm run server`. `server/tsconfig.json` adds Node types and only allows
  syntax that can be stripped.
- **Proof:** renaming `names` to `users` in `protocol.ts` makes `npm run typecheck` fail in
  `LiveConnection.tsx` AND in `server/index.ts`. Without the shared file, each side would keep its
  own copy and the mismatch would only show up at runtime, as a message that silently does nothing.
- **Discriminated union:** every message has a fixed `type`. `switch (message.type)` lets
  TypeScript know the exact shape in each `case`; a `default` with `const x: never = message`
  makes a forgotten new type a compile error.
- **Types are not validation:** `JSON.parse(text) as ClientMessage` checks nothing at runtime.
  Today the server only ignores non-JSON and unknown types; full validation is Demo 9.

## In-memory shared server state (Exercise 7, Demo 5)

`server/WorkspaceSession.ts` holds everything that belongs to the one shared Workspace:

| Member               | What it is                                                      |
| -------------------- | --------------------------------------------------------------- |
| `connections` (Map)  | socket → display name (moved here from Demo 3)                  |
| `bookmarks` (Set)    | shared evidence ids, the **source of truth** for bookmarks      |
| `join(socket)`       | name it, send `welcome` + `workspace-state`, broadcast presence |
| `leave(socket)`      | remove it, broadcast presence (bookmarks stay)                  |
| `sendState(socket)`  | `workspace-state` to one tab (on join and on `request-state`)   |
| `broadcast(message)` | private: the **only** loop over sockets in the whole server     |

- `server/index.ts` only connects WebSocket events to these methods and never loops over sockets.
- A `Set` fits bookmarks: an id is in it or not, never twice.
- **Memory only:** a restart empties both the names and the bookmarks.
- **Late joiner:** tab B joining after bookmarks exist gets them at once in `workspace-state`.

## Live bookmark updates (Exercise 7, Demo 6)

The socket moved from `LiveConnection` into `components/useWorkspaceSocket.ts`, called once by
`BookmarkProvider`, so it stays open on every page (stars are clicked on the Evidence page).
`useBookmarks()` still returns `{ bookmarkedIds, toggleBookmark }`, so `EvidenceCard`,
`WorkspacePage` and `DashboardPage` did not change.

One toggle, step by step:

1. **Click** – `EvidenceCard` calls `toggleBookmark("E14")` (from `useBookmarks()`).
2. **Client message** – `BookmarkProvider` calls `send({ type: "toggle-bookmark", evidenceId })`;
   `useWorkspaceSocket` sends it as JSON if the socket is open. No local state change.
3. **Server update** – `index.ts` receives it, `session.toggleBookmark("E14")` adds or removes the
   id in the `Set`.
4. **Broadcast** – the session sends `{ type: "bookmarks-updated", bookmarks: [...] }` to every
   tab, the sender included.
5. **React state** – each tab's `useWorkspaceSocket` calls `setServerBookmarks(...)`.
6. **UI** – `bookmarkedIds = serverBookmarks ?? []` is derived in `BookmarkProvider`; the star,
   the Workspace list and the Dashboard count re-render in every tab, without a reload.

- **Whole set, not operations:** each message carries the complete list, so a tab only replaces
  its copy. Nothing to apply in order, nothing to merge.
- **Not optimistic:** the clicking tab waits for its own broadcast, so every tab shows exactly what
  the server holds (a few milliseconds on localhost).
- **localStorage:** no longer used for bookmarks; the server is the source of truth.

## Why bookmarks are easy to synchronize (Exercise 7, Demo 7)

**Bookmarks are set-like state.** For every evidence id there are only two possible facts:
_in the set_ or _not in the set_. The server stores exactly that (`Set<string>` in
`WorkspaceSession`), and every change touches **one id only**.

- **Different items never conflict.** Tab A toggles E03 while tab B toggles E07: each toggle
  changes only its own id, so the result is the same in either order (`[E03, E07]`).
- **No partial edits.** An id cannot be "half bookmarked". Compare a shared text note: two people
  edit different words of the same text, and "keep the latest text" deletes one person's work.
- **Same item at the same moment:** Node handles one message at a time, so the two toggles are
  applied one after the other: the first adds the id, the second removes it. Every tab ends up with
  the same list (no corruption), but both users may have meant "add". Toggle = "flip", and two flips
  cancel out. Fix if needed: send the intent instead (`set-bookmark` with `bookmarked: true`),
  which gives the same result no matter how often or in which order it arrives.

**The UI only shows the server's set.** There is no bookmark `useState` in the browser any more:

```
server Set ─▶ bookmarks-updated ─▶ setServerBookmarks (useWorkspaceSocket)
          ─▶ bookmarkedIds = serverBookmarks ?? [] (derived in BookmarkProvider, no own state)
          ─▶ star on EvidenceCard, Workspace list, Dashboard count
```

- A click only **sends** a message; the star changes when the broadcast comes back.
- A change made **without any browser** (`npm run toggle-demo -- E05`) shows up in every open tab.
- The server decides **which** ids are bookmarked. The Workspace list order comes from the
  evidence list (`evidence.filter(...)`), so it is the same in every tab whatever the click order.

**Demo commands** (server running, Workspace open in a browser):

| Command                                | Shows                                        |
| -------------------------------------- | -------------------------------------------- |
| `npm run toggle-demo -- E05`           | the browser follows a change it did not make |
| `npm run toggle-demo -- --two E03 E07` | different items at the same time: both stay  |
| `npm run toggle-demo -- --race E05`    | same item at the same time: the flips cancel |

## Disconnect and reconnect (Exercise 7, Demo 8)

```
Connecting… ─open─▶ Live ─connection lost─▶ Reconnecting… ─(2 s, one retry)─┬─open─▶ Live
                                                                              └─fails─▶ Disconnected
Disconnected ─"Try again" button─▶ Connecting… ─open─▶ Live
```

| Where                              | What                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `components/useWorkspaceSocket.ts` | statuses, ONE retry after `RECONNECT_DELAY_MS`, `request-state` on reconnect, `reconnect()` |
| `components/BookmarkProvider.tsx`  | derives `canToggle` (live only) and `bookmarksMayBeOutdated`                                |
| `components/ConnectionBanner.tsx`  | warning on every page while not live, "Try again" when disconnected                         |
| `evidence/EvidenceCard.tsx`        | star button `disabled` while not live, tooltip says why                                     |
| `workspace/LiveConnection.tsx`     | status pill: Connecting… / Live / Reconnecting… / Disconnected                              |

- **Ask, don't assume:** after reconnecting, the client sends `request-state`. Tested: tab showed
  E05, the server restarted (memory empty), the reconnect replaced the list with `[]`.
- **While offline:** the last known bookmarks stay visible, marked "may be out of date" (an empty
  list would falsely say "nothing bookmarked"). Stars are disabled, so clicks are refused visibly.
  Clicks are not queued: replaying an old "flip" later could undo someone else's change.
- **Only one automatic retry:** no endless loop against a dead server; after that, the user decides.
- **Per tab:** every tab has its own connection, so "Try again" reconnects only that tab.

## Validation and security boundaries (Exercise 7, Demo 9)

Every message is checked in `server/validateMessage.ts` **before** the server acts on it:

| Check (in order)                       | Rejects, for example                    |
| -------------------------------------- | --------------------------------------- |
| size ≤ 4 KB (`maxPayload`, ws library) | 10 KB message → connection closed, 1009 |
| text, not binary                       | `Uint8Array [1,2,3]`                    |
| valid JSON                             | `{"type": "toggle-bookmark", `          |
| a JSON object                          | `42`, `null`, `[...]`                   |
| a known `type`                         | missing, `"delete-everything"`, `123`   |
| `evidenceId` is text                   | missing, `5`                            |
| `evidenceId` exists in `evidence.json` | `"E999"`, `"<img src=x>"`               |

- Rejected → log + `{ type: "error", message }` to **the sender only**; nothing changes, no
  broadcast, no crash. Valid → a **new, clean** message object (extra fields such as `admin: true`
  are dropped).
- `JSON.parse` gives `unknown`, not `ClientMessage`: the code must prove the shape before using it.
- Demo: `npm run bad-client` (server running) sends all of the above and shows the answers.

**What validation protects:** the server process (no crash), the shared state (only real evidence
ids, so other tabs never receive junk) and the size of messages.
**What it does not protect:** _who_ is sending. Without sign-in, anyone who can reach `/ws` can
send valid toggles, and the display name is only a label the server hands out, not an identity.

## Data flow: one bookmark change, from click to every tab (Exercise 7, Demo 10)

```
TAB A (the one that clicks)
  evidence/EvidenceCard.tsx          button click on ☆ (disabled unless canToggle = status "live")
        │  toggleBookmark("E05")
        ▼
  components/BookmarkProvider.tsx    guard: not live -> ignored; no local state change (not optimistic)
        │  send({ type: "toggle-bookmark", evidenceId: "E05" })
        ▼
  components/useWorkspaceSocket.ts   socket open? -> JSON.stringify -> socket.send(...)
        │
        │  WebSocket message (text frame):  {"type":"toggle-bookmark","evidenceId":"E05"}
        │  ws://localhost:5173/ws  ── Vite proxy (ws: true) ──▶  ws://localhost:3001/ws
        ▼
SERVER (one Node process, memory only)
  server/index.ts                    socket.on("message"): binary? -> rejected
        │  validateClientMessage(text, KNOWN_EVIDENCE_IDS)
        ▼
  server/validateMessage.ts          JSON? object? known type? evidenceId text and in evidence.json?
        │  ok -> clean ClientMessage        not ok -> { type: "error" } to TAB A only, STOP
        ▼
  server/WorkspaceSession.ts         toggleBookmark("E05"): Set has it ? delete : add
        │  broadcast({ type: "bookmarks-updated", bookmarks: ["E03", "E05"] })
        │  the ONE loop over all connections in the session
        ▼
  ┌─────────────────────────────┬─────────────────────────────┐
  ▼                             ▼                             ▼
TAB A (sender, gets its own)  TAB B                          TAB C …
  components/useWorkspaceSocket.ts   "message" -> JSON.parse -> switch (type)
        │  case "bookmarks-updated": setServerBookmarks(["E03", "E05"])   (REPLACE the copy)
        ▼
  components/BookmarkProvider.tsx    bookmarkedIds = serverBookmarks ?? []   (derived in render)
        │  Context value changes -> every useBookmarks() reader re-renders
        ▼
  EvidenceCard ★     WorkspacePage "Bookmarked Evidence" list     DashboardPage count
```

Same picture in one line:
`button click → WebSocket message → server validation and in-memory Set → broadcast → React state → updated bookmark UI`

## Limitations of this exercise (Exercise 7, Demo 10)

| Limitation                               | Consequence                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| State in memory only                     | Server restart = all shared bookmarks and names gone                                    |
| One shared session for everyone          | Every visitor sees and changes the same bookmarks; no rooms or teams                    |
| No sign-in                               | Anyone who reaches `/ws` can toggle; names are labels, not identities; no audit         |
| One server process                       | A second instance behind a load balancer would have its own separate Set                |
| One automatic reconnect, no backoff      | A longer outage needs the user to click "Try again" in each tab                         |
| No heartbeat                             | A silently dead connection (Wi-Fi drop, sleep) can look "Live" until TCP times out      |
| `toggle` instead of "set to true/false"  | Two simultaneous toggles of the same item cancel out                                    |
| No version numbers                       | Cannot detect stale writes or ignore old messages after a reconnect                     |
| Whole set in every broadcast             | Fine for 18 items, wasteful for thousands                                               |
| No rate limiting                         | One client may flood the server with valid toggles                                      |
| Offline clicks refused, not queued       | Read-only while disconnected (deliberate, but no offline editing)                       |
| Only bookmarks and presence are live     | Notes and the hypothesis are still local to each tab                                    |
| GitHub Pages deploy is static files only | No `/api` (since Exercise 6) and no `/ws` there: the live features need the Node server |
| Development setup (Vite proxy, `ws://`)  | Production needs `wss://` (TLS) and a real host/proxy for the WebSocket                 |

**Could stay in production:** the shared `protocol.ts` discriminated unions, validation at the
server boundary, the server as source of truth, the session object with one broadcast loop,
whole-state snapshots on join/reconnect, and "derive the UI from the server's state".
**Would need to change:** storage (database / Redis), authentication and per-session authorization,
several sessions/rooms, pub/sub between server instances, heartbeats with exponential backoff,
version numbers, intent-based messages (`set-bookmark`), rate limits and `wss://`.

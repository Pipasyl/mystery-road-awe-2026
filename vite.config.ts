import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  // PROXY: Vite forwards every address starting with /api to the backend on port 3001.
  // The browser sees only one origin (5173), so CORS never blocks anything.
  server: {
    proxy: {
      "/api/": "http://localhost:3001",
      // NEW (Exercise 7, Demo 2): the same idea for the WebSocket.
      // ws: true tells Vite to also pass on the "Upgrade: websocket" handshake,
      // so the browser connects to ws://localhost:5173/ws and Vite forwards it to 3001.
      "/ws": { target: "ws://localhost:3001", ws: true },
    },
  },
});

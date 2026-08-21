# YouTube Watch Party

A real-time YouTube watch-party application built for the intern assignment. It uses React + Vite on the frontend and Node.js + Express + Socket.IO on the backend. Rooms and role permissions are held in memory for the MVP.

## Features
- Create/join a room with a unique room code
- YouTube IFrame player
- Real-time play/pause/seek/video synchronization using Socket.IO
- Host / Moderator / Participant roles
- Host can promote/demote participants and remove participants
- Backend permission enforcement for playback and room-management events
- Responsive UI
- Production deployment configuration for Vercel (frontend) and Render (WebSocket backend)
- `/health` endpoint for Render health checks

These directly cover the assignment's requirements for real-time sync, room-based access, YouTube integration, WebSockets, and role-based access control. See the supplied assignment: fileciteturn0file0L5-L16

## Architecture

Browser (React/Vite) -> Socket.IO -> Node/Express server -> in-memory room state -> Socket.IO broadcast -> all clients.

The server is authoritative for permissions. A Participant cannot call `play`, `pause`, `seek`, or `change_video`; only Host/Moderator can. Role changes and removals are Host-only. This follows the assignment's backend enforcement requirement. fileciteturn0file0L35-L42

## Local setup

Requirements: Node.js 20+.

```bash
npm install
npm run install:all
npm run dev
```

Frontend: http://localhost:5173
Backend: http://localhost:10000

If you run the client separately, create `client/.env`:

```env
VITE_SOCKET_URL=http://localhost:10000
```

For the server, create `server/.env`:

```env
PORT=10000
CLIENT_URL=http://localhost:5173
```

## Deploy backend to Render

1. Push this repository to GitHub.
2. In Render, create a **Web Service** from the repository.
3. Set **Root Directory** to `server`.
4. Build Command: `npm install`
5. Start Command: `npm start`
6. Add environment variable `CLIENT_URL=https://YOUR-VERCEL-APP.vercel.app`.
7. Deploy. Your backend will look like `https://youtube-watch-party-api.onrender.com`.
8. Verify `https://YOUR-RENDER-URL/health` returns JSON with `ok: true`.

The assignment explicitly allows Render for full-stack/WebSocket servers and requires the production app to be publicly reachable. fileciteturn0file0L161-L170

## Deploy frontend to Vercel

1. Import the same GitHub repository into Vercel.
2. Set **Root Directory** to `client`.
3. Framework: Vite (auto-detected).
4. Build Command: `npm run build`.
5. Output Directory: `dist`.
6. Add environment variable:

```env
VITE_SOCKET_URL=https://YOUR-RENDER-URL.onrender.com
```

7. Deploy.
8. Copy the Vercel URL into Render's `CLIENT_URL` variable and redeploy the Render service.

The assignment lists Vercel as an appropriate frontend platform and asks for the live URL in the README. fileciteturn0file0L161-L171

## Important deployment note

This MVP stores rooms in server memory. If the Render service restarts, rooms disappear. For persistent rooms and multi-instance horizontal scaling, add PostgreSQL plus Redis/Socket.IO Redis Adapter. The assignment itself lists persistent rooms and Redis Pub/Sub as bonus scalability ideas. fileciteturn0file0L187-L199

## Interview explanation

- **React/Vite:** renders the room UI and embeds the YouTube player.
- **Socket.IO:** maintains bidirectional real-time communication.
- **Node/Express:** exposes health/room APIs and hosts the Socket.IO server.
- **Room state:** keeps video ID, play state, time, host and participants.
- **RBAC:** every privileged event is checked on the backend before changing state.
- **Deployment:** Vercel hosts the static React build; Render hosts the long-lived WebSocket server.

The requested stack and deployment choices are consistent with the assignment's recommended React + TypeScript/Vite, Node/Express, Socket.IO and Render/Vercel options. fileciteturn0file0L44-L61

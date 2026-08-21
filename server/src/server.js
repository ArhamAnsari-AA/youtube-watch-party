import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { nanoid } from 'nanoid';

const app = express();
const httpServer = createServer(app);

const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

const io = new Server(httpServer, {
  cors: {
    origin: clientUrl,
    methods: ['GET', 'POST']
  }
});

app.use(cors({ origin: clientUrl }));
app.use(express.json());

const rooms = new Map();

const roles = new Set([
  'Host',
  'Moderator',
  'Participant'
]);

function makeRoom(hostSocketId, username, videoId = 'dQw4w9WgXcQ') {

  const roomId = nanoid(7).toUpperCase();
  const userId = nanoid(10);

  const room = {
    id: roomId,

    hostId: userId,

    videoId,

    playState: 'paused',

    currentTime: 0,

    updatedAt: Date.now(),

    participants: new Map([
      [
        userId,
        {
          userId,
          socketId: hostSocketId,
          username,
          role: 'Host'
        }
      ]
    ])
  };

  rooms.set(roomId, room);

  return {
    room,
    userId
  };
}


/*
 * IMPORTANT
 *
 * If video is playing, calculate the current position
 * from updatedAt so a new user joins at the correct time.
 */
function getCurrentTime(room) {

  if (room.playState !== 'playing') {
    return room.currentTime;
  }

  const elapsed =
    (Date.now() - room.updatedAt) / 1000;

  return room.currentTime + elapsed;
}


function publicRoom(room) {

  return {

    roomId: room.id,

    videoId: room.videoId,

    playState: room.playState,

    currentTime: getCurrentTime(room),

    participants: [
      ...room.participants.values()
    ].map(({ socketId, ...user }) => user)

  };
}


function isController(room, userId) {

  const participant =
    room?.participants.get(userId);

  return !!(
    participant &&
    (
      participant.role === 'Host' ||
      participant.role === 'Moderator'
    )
  );
}


function isHost(room, userId) {

  return room?.hostId === userId;
}


function sendState(room) {

  io
    .to(room.id)
    .emit(
      'sync_state',
      publicRoom(room)
    );
}


/*
 * HEALTH
 */
app.get('/health', (_, res) => {

  res.json({
    ok: true,
    rooms: rooms.size
  });

});


/*
 * GET ROOM
 */
app.get('/api/rooms/:roomId', (req, res) => {

  const room =
    rooms.get(
      req.params.roomId.toUpperCase()
    );

  if (!room) {

    return res
      .status(404)
      .json({
        error: 'Room not found'
      });

  }

  res.json(publicRoom(room));

});


io.on('connection', socket => {


  /*
   * CREATE ROOM
   */
  socket.on(
    'create_room',
    ({ username, videoId }, ack) => {

      if (!username?.trim()) {

        return ack?.({
          ok: false,
          error: 'Username is required'
        });

      }

      const {
        room,
        userId
      } = makeRoom(
        socket.id,
        username.trim(),
        videoId || 'dQw4w9WgXcQ'
      );

      socket.join(room.id);

      socket.data = {
        roomId: room.id,
        userId
      };

      ack?.({
        ok: true,
        roomId: room.id,
        userId,
        state: publicRoom(room)
      });

    }
  );


  /*
   * JOIN ROOM
   */
  socket.on(
    'join_room',
    ({ roomId, username }, ack) => {

      const room =
        rooms.get(
          roomId?.toUpperCase()
        );

      if (!room) {

        return ack?.({
          ok: false,
          error: 'Room not found'
        });

      }

      if (!username?.trim()) {

        return ack?.({
          ok: false,
          error: 'Username is required'
        });

      }

      const userId = nanoid(10);

      room.participants.set(
        userId,
        {
          userId,
          socketId: socket.id,
          username: username.trim(),
          role: 'Participant'
        }
      );

      socket.join(room.id);

      socket.data = {
        roomId: room.id,
        userId
      };


      socket.to(room.id).emit(
        'user_joined',
        {
          username: username.trim(),
          userId,
          role: 'Participant',
          participants:
            publicRoom(room).participants
        }
      );


      /*
       * New participant gets the CURRENT
       * playback position.
       */
      ack?.({
        ok: true,
        roomId: room.id,
        userId,
        state: publicRoom(room)
      });

    }
  );


  /*
   * PLAY
   *
   * ONLY Host / Moderator
   */
  socket.on(
    'play',
    (_, ack) => {

      const room =
        rooms.get(socket.data?.roomId);

      const userId =
        socket.data?.userId;

      if (
        !room ||
        !isController(room, userId)
      ) {

        return ack?.({
          ok: false,
          error:
            'Only Host or Moderator can control playback'
        });

      }


      /*
       * Preserve current position before playing.
       */
      room.currentTime =
        getCurrentTime(room);

      room.playState = 'playing';

      room.updatedAt = Date.now();

      sendState(room);

      ack?.({
        ok: true
      });

    }
  );


  /*
   * PAUSE
   *
   * ONLY Host / Moderator
   */
  socket.on(
    'pause',
    ({ time } = {}, ack) => {

      const room =
        rooms.get(socket.data?.roomId);

      const userId =
        socket.data?.userId;

      if (
        !room ||
        !isController(room, userId)
      ) {

        return ack?.({
          ok: false,
          error:
            'Only Host or Moderator can control playback'
        });

      }


      /*
       * Save exact position at pause.
       */
      room.currentTime =
        Number.isFinite(Number(time))
          ? Number(time)
          : getCurrentTime(room);

      room.playState = 'paused';

      room.updatedAt = Date.now();

      sendState(room);

      ack?.({
        ok: true
      });

    }
  );


  /*
   * SEEK
   *
   * ONLY Host / Moderator
   */
  socket.on(
    'seek',
    ({ time }, ack) => {

      const room =
        rooms.get(socket.data?.roomId);

      const userId =
        socket.data?.userId;

      if (
        !room ||
        !isController(room, userId)
      ) {

        return ack?.({
          ok: false,
          error:
            'Only Host or Moderator can seek'
        });

      }

      const newTime =
        Number(time);

      if (
        !Number.isFinite(newTime) ||
        newTime < 0
      ) {

        return ack?.({
          ok: false,
          error: 'Invalid time'
        });

      }


      room.currentTime = newTime;

      room.updatedAt = Date.now();

      sendState(room);

      ack?.({
        ok: true
      });

    }
  );


  /*
   * CHANGE VIDEO
   *
   * ONLY Host / Moderator
   */
  socket.on(
    'change_video',
    ({ videoId }, ack) => {

      const room =
        rooms.get(socket.data?.roomId);

      const userId =
        socket.data?.userId;

      if (
        !room ||
        !isController(room, userId)
      ) {

        return ack?.({
          ok: false,
          error:
            'Only Host or Moderator can change video'
        });

      }

      if (!videoId?.trim()) {

        return ack?.({
          ok: false,
          error: 'Video ID is required'
        });

      }

      room.videoId =
        videoId.trim();

      room.currentTime = 0;

      room.playState = 'paused';

      room.updatedAt = Date.now();

      sendState(room);

      ack?.({
        ok: true
      });

    }
  );


  /*
   * ASSIGN ROLE
   *
   * ONLY HOST
   */
  socket.on(
    'assign_role',
    ({ userId, role }, ack) => {

      const room =
        rooms.get(socket.data?.roomId);

      const currentUserId =
        socket.data?.userId;

      if (
        !room ||
        !isHost(room, currentUserId)
      ) {

        return ack?.({
          ok: false,
          error: 'Host only'
        });

      }


      if (
        !roles.has(role) ||
        role === 'Host'
      ) {

        return ack?.({
          ok: false,
          error: 'Invalid role'
        });

      }


      const participant =
        room.participants.get(userId);

      if (!participant) {

        return ack?.({
          ok: false,
          error: 'Participant not found'
        });

      }


      participant.role = role;


      io
        .to(room.id)
        .emit(
          'role_assigned',
          {
            userId,
            username: participant.username,
            role,
            participants:
              publicRoom(room).participants
          }
        );


      /*
       * Send fresh state after role change.
       */
      sendState(room);

      ack?.({
        ok: true
      });

    }
  );


  /*
   * REMOVE PARTICIPANT
   *
   * ONLY HOST
   */
  socket.on(
    'remove_participant',
    ({ userId }, ack) => {

      const room =
        rooms.get(socket.data?.roomId);

      const currentUserId =
        socket.data?.userId;

      if (
        !room ||
        !isHost(room, currentUserId)
      ) {

        return ack?.({
          ok: false,
          error: 'Host only'
        });

      }


      if (userId === currentUserId) {

        return ack?.({
          ok: false,
          error:
            'Host cannot remove self'
        });

      }


      const participant =
        room.participants.get(userId);

      if (!participant) {

        return ack?.({
          ok: false,
          error:
            'Participant not found'
        });

      }


      room.participants.delete(userId);


      io
        .to(room.id)
        .emit(
          'participant_removed',
          {
            userId,
            participants:
              publicRoom(room).participants
          }
        );


      const targetSocket =
        io.sockets.sockets.get(
          participant.socketId
        );

      targetSocket?.leave(room.id);

      targetSocket?.emit(
        'removed_from_room'
      );


      ack?.({
        ok: true
      });

    }
  );


  /*
   * LEAVE
   */
  socket.on(
    'leave_room',
    (_, ack) => {

      leave(socket);

      ack?.({
        ok: true
      });

    }
  );


  /*
   * DISCONNECT
   */
  socket.on(
    'disconnect',
    () => {

      leave(socket);

    }
  );

});


function leave(socket) {

  const {
    roomId,
    userId
  } = socket.data || {};

  const room =
    rooms.get(roomId);

  if (!room) return;


  const participant =
    room.participants.get(userId);

  if (!participant) return;


  room.participants.delete(userId);


  if (room.participants.size === 0) {

    rooms.delete(roomId);

    return;
  }


  /*
   * If Host leaves,
   * transfer Host role.
   */
  if (room.hostId === userId) {

    const next =
      room.participants
        .values()
        .next()
        .value;

    room.hostId =
      next.userId;

    next.role = 'Host';


    io
      .to(roomId)
      .emit(
        'host_transferred',
        {
          userId: next.userId,
          participants:
            publicRoom(room).participants
        }
      );

  }


  io
    .to(roomId)
    .emit(
      'user_left',
      {
        username: participant.username,
        userId,
        participants:
          publicRoom(room).participants
      }
    );

}


const port =
  Number(process.env.PORT) || 10000;


httpServer.listen(
  port,
  '0.0.0.0',
  () => {

    console.log(
      `Watch Party server listening on ${port}`
    );

  }
);
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import './style.css';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL || 'http://localhost:10000';

const socket = io(SOCKET_URL, {
  autoConnect: false,
});

const defaultVideo = 'dQw4w9WgXcQ';

function extractVideoId(value) {
  if (!value) return '';

  const text = value.trim();

  const match = text.match(
    /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/
  );

  return match ? match[1] : text;
}

function App() {
  const [page, setPage] = useState('home');

  const [username, setUsername] = useState('');
  const [roomId, setRoomId] = useState('');
  const [video, setVideo] = useState(defaultVideo);

  const [room, setRoom] = useState(null);
  const [userId, setUserId] = useState('');

  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [ytReady, setYtReady] = useState(false);

  const player = useRef(null);

  // Prevent player events caused by our own synchronization
  const applyingRemoteState = useRef(false);

  // Used to detect manual seek by Host/Moderator
  const lastKnownTime = useRef(0);

  // ---------------------------------------------------------
  // LOAD YOUTUBE IFRAME API
  // ---------------------------------------------------------

  useEffect(() => {
    if (window.YT && window.YT.Player) {
      setYtReady(true);
      return;
    }

    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    if (!existing) {
      const script = document.createElement('script');

      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;

      document.body.appendChild(script);
    }

    window.onYouTubeIframeAPIReady = () => {
      setYtReady(true);
    };

    return () => {
      window.onYouTubeIframeAPIReady = null;
    };
  }, []);

  // ---------------------------------------------------------
  // SOCKET CONNECTION
  // ---------------------------------------------------------

  useEffect(() => {
    const onConnect = () => {
      console.log('Socket connected:', socket.id);
      setConnected(true);
    };

    const onDisconnect = () => {
      console.log('Socket disconnected');
      setConnected(false);
    };

    const onSyncState = (state) => {
      setRoom(state);
    };

    const onUserJoined = (data) => {
      setRoom((current) => {
        if (!current) return current;

        return {
          ...current,
          participants: data.participants,
        };
      });
    };

    const onUserLeft = (data) => {
      setRoom((current) => {
        if (!current) return current;

        return {
          ...current,
          participants: data.participants,
        };
      });
    };

    const onRoleAssigned = (data) => {
      setRoom((current) => {
        if (!current) return current;

        return {
          ...current,
          participants: data.participants,
        };
      });
    };

    const onParticipantRemoved = (data) => {
      setRoom((current) => {
        if (!current) return current;

        return {
          ...current,
          participants: data.participants,
        };
      });
    };

    const onHostTransferred = (data) => {
      setRoom((current) => {
        if (!current) return current;

        return {
          ...current,
          participants: data.participants,
        };
      });
    };

    const onRemovedFromRoom = () => {
      socket.disconnect();

      setRoom(null);
      setPage('home');
      setError('You were removed from the room by the host.');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    socket.on('sync_state', onSyncState);
    socket.on('user_joined', onUserJoined);
    socket.on('user_left', onUserLeft);
    socket.on('role_assigned', onRoleAssigned);
    socket.on('participant_removed', onParticipantRemoved);
    socket.on('host_transferred', onHostTransferred);
    socket.on('removed_from_room', onRemovedFromRoom);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);

      socket.off('sync_state', onSyncState);
      socket.off('user_joined', onUserJoined);
      socket.off('user_left', onUserLeft);
      socket.off('role_assigned', onRoleAssigned);
      socket.off('participant_removed', onParticipantRemoved);
      socket.off('host_transferred', onHostTransferred);
      socket.off('removed_from_room', onRemovedFromRoom);
    };
  }, []);

  // ---------------------------------------------------------
  // GET CURRENT USER
  // ---------------------------------------------------------

  function me() {
    if (!room) return null;

    return room.participants.find(
      (participant) => participant.userId === userId
    );
  }

  // ---------------------------------------------------------
  // CHECK CONTROLLER
  // Host + Moderator ONLY
  // ---------------------------------------------------------

  function isController() {
    const currentUser = me();

    if (!currentUser) return false;

    return (
      currentUser.role === 'Host' ||
      currentUser.role === 'Moderator'
    );
  }

  // ---------------------------------------------------------
  // CONNECT SOCKET
  // ---------------------------------------------------------

  function connectSocket(callback) {
    if (socket.connected) {
      callback();
      return;
    }

    socket.once('connect', callback);
    socket.connect();
  }

  // ---------------------------------------------------------
  // CREATE ROOM
  // ---------------------------------------------------------

  function createRoom() {
    setError('');

    if (!username.trim()) {
      setError('Please enter your name.');
      return;
    }

    connectSocket(() => {
      socket.emit(
        'create_room',
        {
          username: username.trim(),
          videoId: extractVideoId(video),
        },
        (response) => {
          if (!response?.ok) {
            setError(response?.error || 'Unable to create room.');
            return;
          }

          setUserId(response.userId);
          setRoom(response.state);
          setPage('room');
        }
      );
    });
  }

  // ---------------------------------------------------------
  // JOIN ROOM
  // ---------------------------------------------------------

  function joinRoom() {
    setError('');

    if (!username.trim()) {
      setError('Please enter your name.');
      return;
    }

    if (!roomId.trim()) {
      setError('Please enter room code.');
      return;
    }

    connectSocket(() => {
      socket.emit(
        'join_room',
        {
          roomId: roomId.trim(),
          username: username.trim(),
        },
        (response) => {
          if (!response?.ok) {
            setError(response?.error || 'Unable to join room.');
            return;
          }

          setUserId(response.userId);
          setRoom(response.state);
          setPage('room');
        }
      );
    });
  }

  // ---------------------------------------------------------
  // GENERIC SERVER ACTION
  // ---------------------------------------------------------

  function action(event, payload = {}) {
    socket.emit(event, payload, (response) => {
      if (response && !response.ok) {
        setError(response.error || 'Action failed.');
      }
    });
  }

  // ---------------------------------------------------------
  // CREATE / RECREATE YOUTUBE PLAYER
  // ---------------------------------------------------------

  useEffect(() => {
    if (!room || !ytReady) return;

    const playerElement = document.getElementById('yt-player');

    if (!playerElement) return;

    if (player.current) {
      try {
        player.current.destroy();
      } catch (error) {
        console.log(error);
      }

      player.current = null;
    }

    const controller = isController();

    player.current = new window.YT.Player('yt-player', {
      videoId: room.videoId,

      playerVars: {
        autoplay: 0,
        controls: controller ? 1 : 0,
        disablekb: controller ? 0 : 1,
        fs: controller ? 1 : 0,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
      },

      events: {
        onReady: (event) => {
          lastKnownTime.current = room.currentTime || 0;

          event.target.seekTo(
            room.currentTime || 0,
            true
          );

          if (room.playState === 'playing') {
            event.target.playVideo();
          } else {
            event.target.pauseVideo();
          }
        },

        onStateChange: (event) => {
          if (applyingRemoteState.current) {
            return;
          }

          // ONLY Host / Moderator can control playback
          if (!isController()) {
            return;
          }

          if (
            event.data ===
            window.YT.PlayerState.PLAYING
          ) {
            socket.emit('play');
          }

          if (
            event.data ===
            window.YT.PlayerState.PAUSED
          ) {
            socket.emit('pause');
          }
        },
      },
    });

    return () => {
      if (player.current) {
        try {
          player.current.destroy();
        } catch (error) {
          console.log(error);
        }

        player.current = null;
      }
    };
  }, [room?.videoId, ytReady, userId]);

  // ---------------------------------------------------------
  // APPLY REMOTE PLAY / PAUSE / SEEK
  // ---------------------------------------------------------

  useEffect(() => {
    if (!room || !player.current) return;

    const p = player.current;

    applyingRemoteState.current = true;

    const time = room.currentTime || 0;

    lastKnownTime.current = time;

    try {
      p.seekTo(time, true);

      if (room.playState === 'playing') {
        p.playVideo();
      } else {
        p.pauseVideo();
      }
    } catch (error) {
      console.log(error);
    }

    const timer = setTimeout(() => {
      applyingRemoteState.current = false;
    }, 500);

    return () => clearTimeout(timer);
  }, [
    room?.playState,
    room?.currentTime,
    room?.videoId,
  ]);

  // ---------------------------------------------------------
  // DETECT MANUAL SEEK
  // Host / Moderator only
  // ---------------------------------------------------------

  useEffect(() => {
    if (!room || !player.current) return;
    if (!isController()) return;

    const interval = setInterval(() => {
      if (!player.current) return;
      if (applyingRemoteState.current) return;

      try {
        const currentTime =
          player.current.getCurrentTime();

        if (!Number.isFinite(currentTime)) return;

        const difference = Math.abs(
          currentTime - lastKnownTime.current
        );

        // Detect meaningful seek
        if (difference > 1.5) {
          lastKnownTime.current = currentTime;

          socket.emit('seek', {
            time: currentTime,
          });
        } else {
          lastKnownTime.current = currentTime;
        }
      } catch (error) {
        // Player may not be ready
      }
    }, 500);

    return () => clearInterval(interval);
  }, [room, userId]);

  // ---------------------------------------------------------
  // CHANGE VIDEO
  // ---------------------------------------------------------

  function changeVideo() {
    if (!isController()) {
      setError('Only Host or Moderator can change video.');
      return;
    }

    const id = extractVideoId(video);

    if (!id || id.length !== 11) {
      setError('Please enter a valid YouTube URL or video ID.');
      return;
    }

    setError('');

    action('change_video', {
      videoId: id,
    });
  }

  // ---------------------------------------------------------
  // COPY ROOM LINK
  // ---------------------------------------------------------

  function copyRoomLink() {
    const url = window.location.href;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(url);

      setError('Room link copied!');
      setTimeout(() => setError(''), 1500);
    }
  }

  // ---------------------------------------------------------
  // HOME PAGE
  // ---------------------------------------------------------

  if (page === 'home') {
    return (
      <main className="home">
        <div className="hero">
          <span className="badge">
            ● REAL-TIME WATCH PARTY
          </span>

          <h1>
            Watch together.
            <br />
            <em>Stay in sync.</em>
          </h1>

          <p>
            Share a room, play YouTube together,
            and give your friends the controls.
          </p>

          <div className="card">
            <input
              value={username}
              onChange={(e) =>
                setUsername(e.target.value)
              }
              placeholder="Your name"
            />

            <div className="actions">
              <button
                onClick={createRoom}
                disabled={!username.trim()}
              >
                Create room
              </button>

              <button
                className="secondary"
                onClick={() => {
                  setError('');
                  setPage('join');
                }}
              >
                Join room
              </button>
            </div>

            <small>
              Host gets full control. Joiners start as
              Participants.
            </small>

            {error && (
              <p className="error">{error}</p>
            )}
          </div>
        </div>
      </main>
    );
  }

  // ---------------------------------------------------------
  // JOIN PAGE
  // ---------------------------------------------------------

  if (page === 'join') {
    return (
      <main className="home">
        <div className="card standalone">
          <h2>Join a watch room</h2>

          <input
            value={username}
            onChange={(e) =>
              setUsername(e.target.value)
            }
            placeholder="Your name"
          />

          <input
            value={roomId}
            onChange={(e) =>
              setRoomId(
                e.target.value.toUpperCase()
              )
            }
            placeholder="Room code"
          />

          <button
            onClick={joinRoom}
            disabled={
              !username.trim() ||
              !roomId.trim()
            }
          >
            Join room
          </button>

          <button
            className="link"
            onClick={() => {
              setError('');
              setPage('home');
            }}
          >
            ← Back
          </button>

          {error && (
            <p className="error">{error}</p>
          )}
        </div>
      </main>
    );
  }

  // ---------------------------------------------------------
  // ROOM PAGE
  // ---------------------------------------------------------

  const mine = me();
  const controller = isController();

  return (
    <main className="room-page">
      <header>
        <div className="brand">
          WATCH<span>PARTY</span>
        </div>

        <div className="room-chip">
          ROOM <b>{room.roomId}</b>

          <button onClick={copyRoomLink}>
            Copy link
          </button>
        </div>

        <div className="status">
          <i />
          {connected
            ? 'Connected'
            : 'Reconnecting'}
        </div>
      </header>

      <section className="layout">
        <div>
          <div
            className={
              controller
                ? 'video'
                : 'video participant-video'
            }
          >
            <div id="yt-player" />
          </div>

          <div className="toolbar">
            <div>
              <button
                disabled={!controller}
                onClick={() => action('play')}
              >
                ▶ Play
              </button>

              <button
                disabled={!controller}
                onClick={() => action('pause')}
              >
                Ⅱ Pause
              </button>
            </div>

            <div className="video-input">
              <input
                value={video}
                onChange={(e) =>
                  setVideo(e.target.value)
                }
                disabled={!controller}
                placeholder="Paste YouTube URL or video ID"
              />

              <button
                disabled={!controller}
                onClick={changeVideo}
              >
                Change video
              </button>
            </div>
          </div>

          {error && (
            <p className="error">{error}</p>
          )}

          <div className="info">
            <b>{mine?.role}</b>

            <span>
              {controller
                ? 'You can control playback for everyone.'
                : 'You are watching. Only Host and Moderator can control playback.'}
            </span>
          </div>
        </div>

        <aside>
          <div className="side-head">
            <h3>Participants</h3>

            <span>
              {room.participants.length}
            </span>
          </div>

          {room.participants.map((p) => (
            <div
              className="person"
              key={p.userId}
            >
              <div className="avatar">
                {p.username[0]?.toUpperCase()}
              </div>

              <div className="person-name">
                {p.username}

                {p.userId === userId && (
                  <small> You</small>
                )}

                <span>{p.role}</span>
              </div>

              {mine?.role === 'Host' &&
                p.userId !== userId && (
                  <div className="manage">
                    <select
                      value={p.role}
                      onChange={(e) =>
                        action(
                          'assign_role',
                          {
                            userId: p.userId,
                            role: e.target.value,
                          }
                        )
                      }
                    >
                      <option value="Participant">
                        Participant
                      </option>

                      <option value="Moderator">
                        Moderator
                      </option>
                    </select>

                    <button
                      onClick={() =>
                        action(
                          'remove_participant',
                          {
                            userId: p.userId,
                          }
                        )
                      }
                    >
                      Remove
                    </button>
                  </div>
                )}
            </div>
          ))}

          <div className="legend">
            <b>Host</b> Full control
            <br />

            <b>Moderator</b> Playback control
            <br />

            <b>Participant</b> Watch only
          </div>
        </aside>
      </section>
    </main>
  );
}

createRoot(
  document.getElementById('root')
).render(<App />);
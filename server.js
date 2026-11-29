const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
const PORT = process.env.PORT || 3000;
const rooms = new Map();
const BEATS = ["Trap", "Boom Bap", "Drill", "Funk", "Old School", "Grime", "Plug", "Detroit"];

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_, res) => res.json({ ok: true, service: "duelo-de-rimas" }));

function code() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function publicRoom(room) {
  return {
    code: room.code,
    name: room.name,
    hostId: room.hostId,
    status: room.status,
    round: room.round,
    beat: room.beat,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      role: p.role,
      team: p.team
    })),
    votes: room.votes,
    winner: room.winner,
    scores: room.scores
  };
}

function emitRoom(room) {
  io.to(room.code).emit("room:update", publicRoom(room));
}

function fail(socket, message) {
  socket.emit("app:error", message);
}

io.on("connection", socket => {
  socket.on("room:create", ({ name, playerName }) => {
    if (!playerName?.trim() || !name?.trim()) {
      return fail(socket, "Informe seu nome e o nome da sala.");
    }

    let id = code();
    while (rooms.has(id)) id = code();

    const room = {
      code: id,
      name: name.trim().slice(0, 40),
      hostId: socket.id,
      status: "lobby",
      round: 1,
      beat: null,
      players: [],
      votes: {},
      winner: null,
      scores: {}
    };

    room.players.push({
      id: socket.id,
      name: playerName.trim().slice(0, 24),
      role: "mc",
      team: null
    });

    rooms.set(id, room);
    socket.join(id);
    socket.data.room = id;
    socket.emit("room:joined", publicRoom(room));
    emitRoom(room);
  });

  socket.on("room:join", ({ code: rawCode, playerName, role }) => {
    const id = String(rawCode || "").trim().toUpperCase();
    const room = rooms.get(id);

    if (!room) return fail(socket, "Sala não encontrada. Confira o código.");
    if (!playerName?.trim()) return fail(socket, "Informe seu nome.");
    if (room.status !== "lobby") return fail(socket, "A batalha já começou.");

    const chosenRole = role === "judge" ? "judge" : "mc";
    const count = room.players.filter(p => p.role === chosenRole).length;

    if (chosenRole === "mc" && count >= 4) {
      return fail(socket, "As quatro vagas de MC já foram preenchidas.");
    }

    if (chosenRole === "judge" && count >= 3) {
      return fail(socket, "As três vagas de jurado já foram preenchidas.");
    }

    const player = {
      id: socket.id,
      name: playerName.trim().slice(0, 24),
      role: chosenRole,
      team: null
    };

    room.players.push(player);
    socket.join(id);
    socket.data.room = id;
    socket.emit("room:joined", publicRoom(room));
    emitRoom(room);
  });

  socket.on("player:team", team => {
    const room = rooms.get(socket.data.room);
    if (!room || room.status !== "lobby") return;

    const player = room.players.find(p => p.id === socket.id);

    if (!player || player.role !== "mc" || !["A", "B"].includes(team)) return;

    const teamCount = room.players.filter(
      p => p.role === "mc" && p.team === team && p.id !== socket.id
    ).length;

    if (teamCount >= 2) {
      return fail(socket, "Esse time já tem dois MCs.");
    }

    player.team = team;
    emitRoom(room);
  });

  socket.on("battle:start", () => {
    const room = rooms.get(socket.data.room);

    if (!room || room.hostId !== socket.id) {
      return fail(socket, "Somente o anfitrião pode iniciar.");
    }

    if (room.status !== "lobby") return;

    const mcs = room.players.filter(p => p.role === "mc");
    const judges = room.players.filter(p => p.role === "judge");
    const teamA = mcs.filter(p => p.team === "A");
    const teamB = mcs.filter(p => p.team === "B");

    if (teamA.length < 1 || teamB.length < 1 || judges.length < 1) {
      return fail(
        socket,
        "Para iniciar, é necessário pelo menos 1 MC em cada time e 1 jurado."
      );
    }

    room.status = "battle";
    room.round = 1;
    room.beat = BEATS[Math.floor(Math.random() * BEATS.length)];
    room.votes = {};
    room.winner = null;

    emitRoom(room);
  });

  socket.on("battle:next-round", () => {
    const room = rooms.get(socket.data.room);

    if (!room || room.hostId !== socket.id || room.status !== "battle") return;

    if (room.round < 3) {
      room.round++;
      room.beat = BEATS[Math.floor(Math.random() * BEATS.length)];
      room.votes = {};
      emitRoom(room);
    } else {
      room.status = "voting";
      emitRoom(room);
    }
  });

  socket.on("vote:cast", team => {
    const room = rooms.get(socket.data.room);

    if (!room || room.status !== "voting" || !["A", "B"].includes(team)) return;

    const judge = room.players.find(
      p => p.id === socket.id && p.role === "judge"
    );

    if (!judge) return fail(socket, "Somente os jurados podem votar.");

    room.votes[socket.id] = team;
    emitRoom(room);

    const judges = room.players.filter(p => p.role === "judge");

    if (judges.length > 0 && judges.every(j => room.votes[j.id])) {
      const a = Object.values(room.votes).filter(v => v === "A").length;
      const b = Object.values(room.votes).filter(v => v === "B").length;

      room.winner = a === b ? "Empate" : a > b ? "A" : "B";

      if (room.winner !== "Empate") {
        room.players
          .filter(p => p.role === "mc" && p.team === room.winner)
          .forEach(p => {
            room.scores[p.name] = (room.scores[p.name] || 0) + 1;
          });
      }

      room.status = "result";
      emitRoom(room);
    }
  });

  socket.on("voice:signal", ({ to, signal }) => {
    if (typeof to === "string" && signal) {
      io.to(to).emit("voice:signal", {
        from: socket.id,
        signal
      });
    }
  });

  socket.on("disconnect", () => {
    const id = socket.data.room;
    const room = rooms.get(id);

    if (!room) return;

    room.players = room.players.filter(p => p.id !== socket.id);

    if (!room.players.length) {
      rooms.delete(id);
    } else {
      if (room.hostId === socket.id) {
        room.hostId = room.players[0].id;
      }

      delete room.votes[socket.id];
      emitRoom(room);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Duelo de Rimas rodando na porta ${PORT}`);
});

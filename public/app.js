
const socket = io();
const $ = id => document.getElementById(id);

let me = null;
let room = null;
let localStream = null;
const peers = new Map();

let clockInterval = null;

function error(msg) {
  $("error").textContent = msg || "";
}

document.querySelectorAll(".tab").forEach(b => {
  b.onclick = () => {
    document.querySelectorAll(".tab").forEach(x =>
      x.classList.remove("active")
    );

    b.classList.add("active");
    $("createForm").hidden = b.dataset.tab !== "create";
    $("joinForm").hidden = b.dataset.tab !== "join";
    error("");
  };
});

$("createBtn").onclick = () => {
  error("");
  socket.emit("room:create", {
    name: $("roomName").value,
    playerName: $("playerName").value
  });
};

$("joinBtn").onclick = () => {
  error("");
  socket.emit("room:join", {
    code: $("roomCode").value,
    playerName: $("playerName").value,
    role: $("role").value
  });
};

socket.on("app:error", error);

socket.on("room:joined", r => {
  room = r;
  me = socket.id;

  $("entry").hidden = true;
  $("room").hidden = false;

  render(r);
  setupVoice();
});

socket.on("room:update", r => {
  room = r;
  render(r);
});

function render(r) {
  $("roomCodeView").textContent = r.code;
  $("roomTitle").textContent = r.name;

  const fill = (id, people) => {
    $(id).innerHTML = people.length
      ? people.map(p =>
          `<div class="person">
            ${escapeHtml(p.name)}
            ${p.id === r.hostId ? "👑" : ""}
            ${p.id === socket.id ? "(você)" : ""}
          </div>`
        ).join("")
      : '<span class="muted">Vaga disponível</span>';
  };

  fill("teamA", r.players.filter(
    p => p.role === "mc" && p.team === "A"
  ));

  fill("teamB", r.players.filter(
    p => p.role === "mc" && p.team === "B"
  ));

  fill("judges", r.players.filter(
    p => p.role === "judge"
  ));

  const self = r.players.find(p => p.id === socket.id);

  $("teamControls").hidden =
    !self || self.role !== "mc" || r.status !== "lobby";

  $("startBtn").hidden =
    socket.id !== r.hostId || r.status !== "lobby";

  $("battleBox").hidden = r.status !== "battle";
  $("voteBox").hidden = r.status !== "voting";
  $("resultBox").hidden = r.status !== "result";

  $("status").textContent = ({
    lobby: "Aguardando participantes",
    battle: "🔥 Batalha em andamento",
    voting: "⚖️ Jurados votando",
    result: "🏆 Batalha finalizada"
  })[r.status];

  if (r.status === "battle") {
    $("beatName").textContent = r.beat;
    $("roundNum").textContent = r.round;

    showTurn(r);
  } else {
    clearInterval(clockInterval);
    clockInterval = null;
  }

  if (r.status === "voting") {
    $("voteCount").textContent =
      `Votos registrados: ${Object.keys(r.votes || {}).length}/3`;

    const alreadyVoted = Boolean(r.votes && r.votes[socket.id]);

    document.querySelectorAll("[data-vote]").forEach(b => {
      b.disabled = alreadyVoted;
    });

    const voteText = $("voteBox").querySelector("p");
    if (voteText) {
      voteText.textContent = alreadyVoted
        ? "Seu voto já foi registrado. Aguarde os outros jurados."
        : "Escolha a melhor dupla.";
    }
  }

  if (r.status === "result") {
    $("winnerText").textContent =
      r.winner === "Empate"
        ? "🤝 Empate!"
        : `🏆 Dupla ${r.winner} venceu!`;

    $("ranking").innerHTML =
      Object.entries(r.scores || {})
        .sort((a, b) => b[1] - a[1])
        .map(([n, s]) =>
          `<div class="person">${escapeHtml(n)} — ${s} ponto(s)</div>`
        ).join("") || "Sem pontos ainda.";
  }
}

function showTurn(r) {
  let turnName = $("turnName");
  let turnTimer = $("turnTimer");

  // Cria os espaços do MC e do cronômetro caso ainda não existam
  if (!turnName) {
    turnName = document.createElement("h2");
    turnName.id = "turnName";
    turnName.className = "turn-name";
    $("battleBox").prepend(turnName);
  }

  if (!turnTimer) {
    turnTimer = document.createElement("div");
    turnTimer.id = "turnTimer";
    turnTimer.className = "turn-timer";
    $("battleBox").prepend(turnTimer);
  }

  const current = r.currentTurn;

  if (!current || !r.turnEndsAt) {
    turnName.textContent = "Preparando próximo MC...";
    turnTimer.textContent = "--";
    return;
  }

  turnName.textContent =
    `🎤 Vez de ${current.name} — Dupla ${current.team}`;

  clearInterval(clockInterval);

  function updateClock() {
    const remaining = Math.max(
      0,
      Math.ceil((r.turnEndsAt - Date.now()) / 1000)
    );

    turnTimer.textContent = `⏱️ ${remaining}s`;

    if (remaining <= 5) {
      turnTimer.classList.add("urgent");
    } else {
      turnTimer.classList.remove("urgent");
    }
  }

  updateClock();
  clockInterval = setInterval(updateClock, 250);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

document.querySelectorAll("[data-team]").forEach(b => {
  b.onclick = () => socket.emit("player:team", b.dataset.team);
});

$("startBtn").onclick = () => socket.emit("battle:start");

// Não precisa mais avançar manualmente
$("nextRound").hidden = true;

document.querySelectorAll("[data-vote]").forEach(b => {
  b.onclick = () => socket.emit("vote:cast", b.dataset.vote);
});

$("copyBtn").onclick = () => {
  navigator.clipboard.writeText(room.code).then(() => {
    $("copyBtn").textContent = "Copiado!";
  });
};

$("newBattle").onclick = () => {
  error("Para uma nova batalha, todos devem voltar à sala e criar uma nova sessão.");
};

// VOICE
async function setupVoice() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true
      },
      video: false
    });

    socket.on("room:update", async r => {
      for (const p of r.players) {
        if (p.id !== socket.id && !peers.has(p.id)) {
          await makePeer(p.id, true);
        }
      }
    });

    socket.on("voice:signal", async ({ from, signal }) => {
      let pc = peers.get(from);

      if (!pc) {
        pc = await makePeer(from, false);
      }

      if (signal.description) {
        await pc.setRemoteDescription(signal.description);

        if (signal.description.type === "offer") {
          await pc.setLocalDescription(
            await pc.createAnswer()
          );

          socket.emit("voice:signal", {
            to: from,
            signal: {
              description: pc.localDescription
            }
          });
        }
      }

      if (signal.candidate) {
        try {
          await pc.addIceCandidate(signal.candidate);
        } catch (e) {}
      }
    });

  } catch (e) {
    error("Permita o acesso ao microfone para usar o Voice. A sala continua disponível sem áudio.");
  }
}

async function makePeer(id, initiator) {
  if (!localStream || peers.has(id)) {
    return peers.get(id);
  }

  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" }
    ]
  });

  peers.set(id, pc);

  localStream.getTracks().forEach(t => {
    pc.addTrack(t, localStream);
  });

  pc.ontrack = e => {
    let audio = document.getElementById("audio-" + id);

    if (!audio) {
      audio = document.createElement("audio");
      audio.id = "audio-" + id;
      audio.autoplay = true;
      audio.playsInline = true;
      document.body.appendChild(audio);
    }

    audio.srcObject = e.streams[0];
    audio.play().catch(() => {});
  };

  pc.onicecandidate = e => {
    if (e.candidate) {
      socket.emit("voice:signal", {
        to: id,
        signal: { candidate: e.candidate }
      });
    }
  };

  if (initiator) {
    await pc.setLocalDescription(
      await pc.createOffer()
    );

    socket.emit("voice:signal", {
      to: id,
      signal: {
        description: pc.localDescription
      }
    });
  }

  return pc;
}

window.addEventListener("beforeunload", () => {
  clearInterval(clockInterval);

  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
  }
});

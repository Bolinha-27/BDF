const socket = io();
const $ = id => document.getElementById(id);
let me = null, room = null;
let localStream = null;
const peers = new Map();
function error(msg){$("error").textContent=msg||""}
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));b.classList.add("active");$("createForm").hidden=b.dataset.tab!=="create";$("joinForm").hidden=b.dataset.tab!=="join";error("")});
$("createBtn").onclick=()=>{error("");socket.emit("room:create",{name:$("roomName").value,playerName:$("playerName").value})};
$("joinBtn").onclick=()=>{error("");socket.emit("room:join",{code:$("roomCode").value,playerName:$("playerName").value,role:$("role").value})};
socket.on("app:error",error);
socket.on("room:joined",r=>{room=r;me=socket.id;$("entry").hidden=true;$("room").hidden=false;render(r);setupVoice()});
socket.on("room:update",r=>{room=r;render(r);});
function render(r){
$("roomCodeView").textContent=r.code;$("roomTitle").textContent=r.name;
const fill=(id,people)=>$(id).innerHTML=people.length?people.map(p=>`<div class="person">${escapeHtml(p.name)} ${p.id===r.hostId?"👑":""} ${p.id===socket.id?"(você)":""}</div>`).join(""):'<span class="muted">Vaga disponível</span>';
fill("teamA",r.players.filter(p=>p.role==="mc"&&p.team==="A"));fill("teamB",r.players.filter(p=>p.role==="mc"&&p.team==="B"));fill("judges",r.players.filter(p=>p.role==="judge"));
const self=r.players.find(p=>p.id===socket.id);
$("teamControls").hidden=!self||self.role!=="mc"||r.status!=="lobby";
$("startBtn").hidden=socket.id!==r.hostId||r.status!=="lobby";
$("battleBox").hidden=r.status!=="battle";$("voteBox").hidden=r.status!=="voting";$("resultBox").hidden=r.status!=="result";
$("status").textContent=({lobby:"Aguardando participantes",battle:"Batalha em andamento",voting:"Jurados votando",result:"Batalha finalizada"})[r.status];
if(r.status==="battle"){$("beatName").textContent=r.beat;$("roundNum").textContent=r.round}
if(r.status==="voting")$("voteCount").textContent=`Votos registrados: ${Object.keys(r.votes||{}).length}/3`;
if(r.status==="result"){
$("winnerText").textContent=r.winner==="Empate"?"🤝 Empate!":`🏆 Dupla ${r.winner} venceu!`;
$("ranking").innerHTML=Object.entries(r.scores||{}).sort((a,b)=>b[1]-a[1]).map(([n,s])=>`<div class="person">${escapeHtml(n)} — ${s} ponto(s)</div>`).join("")||"Sem pontos ainda.";
}
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
document.querySelectorAll("[data-team]").forEach(b=>b.onclick=()=>socket.emit("player:team",b.dataset.team));
$("startBtn").onclick=()=>socket.emit("battle:start");
$("nextRound").onclick=()=>socket.emit("battle:next-round");
document.querySelectorAll("[data-vote]").forEach(b=>b.onclick=()=>socket.emit("vote:cast",b.dataset.vote));
$("copyBtn").onclick=()=>navigator.clipboard.writeText(room.code).then(()=>{$("copyBtn").textContent="Copiado!"});
$("newBattle").onclick=()=>{error("Para uma nova batalha, todos devem voltar à sala e o anfitrião reiniciar a sessão.")};

async function setupVoice(){
  try{
    localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
    // Malha WebRTC entre participantes da mesma sala.
    socket.on("room:update", async r=>{for(const p of r.players){if(p.id!==socket.id&&!peers.has(p.id))await makePeer(p.id,true)}});
    socket.on("voice:signal",async ({from,signal})=>{
      let pc=peers.get(from);if(!pc)pc=await makePeer(from,false);
      if(signal.description){await pc.setRemoteDescription(signal.description);if(signal.description.type==="offer"){await pc.setLocalDescription(await pc.createAnswer());socket.emit("voice:signal",{to:from,signal:{description:pc.localDescription}})}}
      if(signal.candidate)try{await pc.addIceCandidate(signal.candidate)}catch(e){}
    });
  }catch(e){error("Permita o acesso ao microfone para usar o Voice. A sala continua disponível sem áudio.")}
}
async function makePeer(id,initiator){
  if(!localStream||peers.has(id))return peers.get(id);
  const pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});peers.set(id,pc);
  localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));
  pc.ontrack=e=>{let a=document.getElementById("audio-"+id);if(!a){a=document.createElement("audio");a.id="audio-"+id;a.autoplay=true;document.body.appendChild(a)}a.srcObject=e.streams[0]};
  pc.onicecandidate=e=>{if(e.candidate)socket.emit("voice:signal",{to:id,signal:{candidate:e.candidate}})};
  if(initiator){await pc.setLocalDescription(await pc.createOffer());socket.emit("voice:signal",{to:id,signal:{description:pc.localDescription}})}
  return pc;
}
window.addEventListener("beforeunload",()=>{if(localStream)localStream.getTracks().forEach(t=>t.stop())});

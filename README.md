# Duelo de Rimas — salas online

## O que este projeto já implementa
- Criação de sala com código aleatório de 6 caracteres.
- Entrada por código como MC ou jurado.
- Limite de 4 MCs e 3 jurados.
- Seleção de dupla A ou B (2 MCs por dupla).
- Início da batalha pelo anfitrião.
- 3 rounds com sorteio de estilo de beat.
- Votação dos 3 jurados e atribuição de 1 ponto a cada MC da dupla vencedora.
- Base de comunicação de áudio via WebRTC (malha entre participantes).

## Rodar localmente
Requer Node.js 20 ou superior.

```bash
npm install
npm start
```

Abra http://localhost:3000 em um navegador.

Para testar entre celulares na mesma rede Wi-Fi, use o IP local do computador, por exemplo `http://192.168.0.10:3000`.

## Publicar na internet
Publique este projeto em um serviço que rode aplicações Node.js (por exemplo Render, Railway ou VPS):
1. Envie os arquivos do projeto para um repositório Git.
2. Crie um serviço Web Node.
3. Comando de build: `npm install`
4. Comando de start: `npm start`
5. Use a URL HTTPS fornecida para abrir nos celulares.

O microfone do navegador exige contexto seguro: HTTPS (ou localhost).
Para conexões WebRTC mais confiáveis em redes móveis e NATs restritivos, configure servidores TURN e adicione suas credenciais em `iceServers` no `public/app.js`.

## Limitações importantes desta primeira versão
- As salas ficam apenas na memória do servidor; reiniciar o processo apaga as salas e pontos.
- A sinalização de voz é um protótipo WebRTC em malha. Para produção, implemente controle robusto de ofertas/renegociação e use um SFU (ex.: LiveKit) para grupos maiores e áudio mais estável.
- O sorteio seleciona o estilo do beat, mas ainda não há arquivos de beats licenciados nem reprodução sincronizada.
- O cronômetro visual de 20 segundos e a ordem automática dos quatro MCs ainda precisam ser conectados à lógica de apresentação.
- O anfitrião é transferido quando sai, mas o encerramento/reinício de partidas precisa de fluxo adicional.
- Adicione autenticação, persistência em banco, moderação e validação de permissões antes de abrir ao público.

## Saúde do servidor
`GET /health` retorna `{ "ok": true }`.

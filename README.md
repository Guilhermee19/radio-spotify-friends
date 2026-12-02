# Radio Friends — a rádio 24h da sua galera no Spotify

> Junta as **músicas curtidas** de cada amigo no Spotify numa mistura só e toca **sincronizada** para todo mundo que estiver ouvindo, como uma Jam que nunca desliga. Funciona **na web** e como **app para PC** (Tauri), com votação para pular, reações ao vivo e chat.

![Rádio tocando, com a fila e reações ao vivo](docs/screenshots/radio.jpg)

> **Versão 0.1.0, MVP.** Precisa de um app no painel de desenvolvedor do Spotify; em modo de desenvolvimento, só os amigos cadastrados nele conseguem entrar. Os prints usam uma rádio de demonstração com dados fictícios.

---

## Sobre o projeto

A Jam oficial do Spotify acaba quando o anfitrião fecha o app, e a API não deixa criar nem controlar uma. O Radio Friends é uma "Jam própria": o **servidor é o dono do relógio**, sabe qual faixa está tocando e desde quando, e continua tocando mesmo sem ninguém online. Quem chega cai na mesma música, no mesmo segundo.

O visual parte do Spotify (escuro, verde) com um acabamento no estilo Apple: vidro fosco, a capa da música desfocada no fundo e animações com mola em quase tudo.

### 💚 Curtidas de todo mundo, misturadas
- Cada amigo entra com **Entrar com Spotify** e as músicas que ele curtiu vão para a mistura da rádio.
- A mistura **reveza entre as pessoas**: quem tem 30 curtidas toca tanto quanto quem tem 500.
- Músicas curtidas por 2 ou mais amigos aparecem mais e ganham o selo **em comum**. A tela mostra de quem é cada faixa.
- Nada se repete enquanto houver música nova na rádio.

![Tela inicial com as rádios do usuário](docs/screenshots/home.jpg)

### 🎧 Todo mundo no mesmo segundo
Duas formas de ouvir, escolhidas no ícone de saída da barra do player:

| Modo | Como funciona | Quando usar |
| --- | --- | --- |
| **Neste navegador** | Spotify Web Playback SDK toca direto na página | Chrome, Edge e Firefox no PC |
| **Meu app do Spotify** | O servidor dá play no aparelho ativo (PC, celular, caixa de som) via Spotify Connect | No app de PC e no celular. Se o navegador não suportar o SDK, o app troca sozinho |

Quando a faixa acaba, o servidor manda a próxima para todos ao mesmo tempo.

### ♾️ Sempre no ar
- As rádios tocam no servidor, com ou sem gente ouvindo.
- A cada troca de faixa o estado é salvo. Se o servidor cair às 14:00 e voltar às 14:07, a rádio retoma na música que estaria tocando às 14:07, no segundo certo.
- As curtidas de todo mundo são relidas a cada 6 horas, e quem entra numa rádio já entra na mistura na hora.

### 🔥 Votar para pular e reações ao vivo
- Quem está na rádio vota para pular. A música pula com a **maioria de quem está online** (1 → 1, 2 → 2, 4 → 3). O dono da rádio pula na hora.
- Reações em emoji (🔥 ❤️ 😂 🕺 👏 🤯) sobem pela capa para todo mundo, com o nome de quem reagiu.

### 💬 Chat da rádio
- Bolhas no estilo iMessage, mensagens agrupadas por pessoa e contador de não lidas na aba.
- As últimas 50 mensagens ficam salvas junto com a rádio e continuam lá depois de um restart.
- Limite de 300 caracteres e uma mensagem a cada 0,7 s por pessoa.

![Chat da rádio](docs/screenshots/chat.jpg)

### 💚 Salvar nas minhas curtidas
- Gostou da música de um amigo? O coração ao lado do título (e na barra do player) salva a faixa direto nas **suas curtidas do Spotify**. Clicar de novo tira.
- O coração já aparece cheio quando a música está nas suas curtidas, e a faixa salva entra na sua parte da mistura na próxima vez que a rádio reler as curtidas.
- Precisa da permissão `user-library-modify`. Quem conectou o Spotify antes dessa versão vê um aviso com o botão **Reconectar** na primeira vez que tenta salvar.

### 🎛️ Filtros da mistura
- O dono da rádio escolhe o clima: **Tudo**, **Em comum** (só o que 2 ou mais amigos curtiram) e/ou uma **década** (Anos 80, Anos 2000…). Dá para combinar, tipo "em comum dos anos 2000".
- As décadas aparecem conforme as curtidas da galera, com quantas músicas cada uma tem.
- A música atual continua tocando e a fila é refeita na hora. Os outros veem qual filtro está valendo.
- O filtro fica salvo com a rádio e volta depois de um restart. Se ninguém mais tiver músicas que passem nele, a rádio volta a tocar tudo.

### 🖥️ Web e app para PC
O app de PC é uma casca leve em **Tauri 2**, que usa o WebView do próprio Windows em vez de embutir um navegador, e abre o seu servidor numa janela nativa. Publicou front novo no servidor, o app já está atualizado, sem reinstalar. A tela de abertura confere se o servidor está no ar e permite trocar o endereço.

- **Ícone na bandeja**: fechar a janela deixa o app na bandeja, e a rádio continua tocando. Pelo menu do ícone dá para abrir, ouvir/parar, votar para pular e sair.
- **Atalhos globais**, que funcionam com o app em segundo plano:

  | Atalho | Ação |
  |---|---|
  | `Ctrl+Alt+P` | Ouvir / parar |
  | `Ctrl+Alt+→` | Votar para pular |
  | `Ctrl+Alt+R` | Abrir a janela |

  Se outro programa já usa algum desses atalhos, o app abre normalmente, só sem aquele atalho.
- Abrir o app de novo só traz a janela que já está aberta.

**Teclas de mídia** (play/pause e próxima) e o painel de mídia do sistema, com capa e nome da música, funcionam no app e no navegador quando a rádio toca na própria página (modo "Neste navegador"). No modo "Meu app do Spotify", as teclas continuam controlando o Spotify.

### 🔒 Tokens protegidos
Os tokens do Spotify de cada pessoa ficam no banco **criptografados com AES-256-GCM**. Só o servidor guarda a chave, e o banco não é acessível pelo navegador (RLS sem policies).

![Tela de login](docs/screenshots/login.jpg)

### 🗺️ Em breve
- Rodar várias instâncias do servidor (Redis ou lock no banco).

---

## Tecnologias utilizadas

| Categoria | Tecnologia |
| --- | --- |
| Front | [React 18](https://react.dev/) + [TypeScript 5](https://www.typescriptlang.org/) |
| Build | [Vite 5](https://vitejs.dev/) com [plugin React](https://github.com/vitejs/vite-plugin-react) |
| Animações | [Framer Motion 11](https://motion.dev/) |
| Ícones | [Lucide](https://lucide.dev/) |
| Rotas | [React Router 6](https://reactrouter.com/) |
| Estilo | CSS puro com tokens (vidro, desfoque, tema escuro) |
| Back-end | [Node.js 20+](https://nodejs.org/) + [Express 4](https://expressjs.com/) |
| Tempo real | [Socket.IO 4](https://socket.io/) (estado da rádio, sincronia, reações e chat) |
| Spotify | [Web API](https://developer.spotify.com/documentation/web-api) (OAuth, curtidas, player) e [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk) |
| Banco | [Supabase](https://supabase.com/) (Postgres) ou arquivo JSON local em dev |
| Sessão e segurança | [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken), AES-256-GCM do `node:crypto` |
| App de PC | [Tauri 2](https://tauri.app/) (Rust + WebView2) |
| Qualidade | `node --test` no servidor, `tsc` no build do front e [GitHub Actions](https://github.com/features/actions) em todo PR |

---

## Estrutura

```
server/                      # Back-end Node: login, mistura, relógio da rádio e tempo real
├── src/
│   ├── index.js             # Sobe Express + Socket.IO e serve o front buildado (web/dist)
│   ├── auth.js              # Login OAuth do Spotify e sessão (JWT)
│   ├── spotify.js           # Cliente da Web API: tokens, curtidas e player
│   ├── crypto.js            # Criptografia dos tokens (AES-256-GCM)
│   ├── routes.js            # API REST: /api/me, /api/rooms…
│   ├── socket.js            # Eventos em tempo real: entrar, ouvir, pular, reagir, chat
│   ├── radio/
│   │   ├── mixer.js         # Mistura das curtidas (revezamento + em comum)
│   │   ├── engine.js        # Uma rádio: fila, relógio, votação, reações e chat
│   │   ├── persistence.js   # Salva e retoma o estado depois de restart
│   │   └── manager.js       # Liga todas as rádios na subida do servidor
│   └── store/               # Supabase ou JSON local, com a camada de criptografia
└── .env.example

web/                         # Front React (o mesmo para web e app de PC)
├── src/
│   ├── pages/               # Login, Home e a tela da Rádio
│   ├── components/          # Sidebar, PlayerBar, Chat, Reactions, CreateRadio, bits
│   ├── lib/                 # api, socket, radio (contexto do player), toast, SDK do Spotify
│   └── styles.css           # Tokens e estilos de todas as telas
└── vite.config.ts           # Proxy de /api, /auth e /socket.io para o servidor em dev

desktop/                     # App de PC (Tauri 2)
├── shell/index.html         # Tela de abertura: confere o servidor e abre a rádio nele
└── src-tauri/               # Projeto Rust, ícones e tauri.conf.json

docs/
├── GUIA.md                  # Produção, banco de dados, segurança e limites do Spotify
└── screenshots/             # Prints do README
```

---

## Como rodar localmente

Pré-requisitos:

| Ferramenta | Observação |
| --- | --- |
| [Node.js](https://nodejs.org/) 20+ | `winget install OpenJS.NodeJS.LTS` |
| Conta Spotify **Premium** | Para tocar sincronizado. Contas Free entram e acompanham, mas não tocam |
| App no [painel do Spotify](https://developer.spotify.com/dashboard) | Veja o passo a passo abaixo |
| [Rust](https://rustup.rs/) + MSVC Build Tools | Só para o app de PC |

**1. Crie o app no Spotify**
1. No [painel de desenvolvedor](https://developer.spotify.com/dashboard), crie um app e marque **Web API** e **Web Playback SDK**.
2. Em **Redirect URIs**, adicione `http://127.0.0.1:4000/auth/callback`. O Spotify não aceita `localhost`: use `127.0.0.1` em dev e `https://` em produção.
3. Em **User Management**, cadastre o e-mail da conta Spotify de cada amigo.

**2. Suba o servidor e o front**

> **No Windows, o atalho é dar dois cliques em [`rodar-local.bat`](rodar-local.bat).** Ele confere o Node, cria o `server/.env` se faltar (e avisa se as credenciais do Spotify estiverem vazias), instala as dependências na primeira vez, confere se as portas 4000 e 5173 estão livres, roda os testes, sobe servidor e front em janelas próprias e abre o navegador. Para parar tudo, aperte qualquer tecla na janela do script.

Ou, manualmente:

```bash
# Clonar o repositório
git clone https://github.com/Guilhermee19/radio-spotify-friends.git
cd radio-spotify-friends

# Servidor (http://127.0.0.1:4000)
cd server
cp .env.example .env      # preencha SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET
npm install
npm run dev

# Em outro terminal: front (http://127.0.0.1:5173)
cd web
npm install
npm run dev
```

Depois, abra `http://127.0.0.1:5173/` (com `127.0.0.1`, não `localhost`).

> Sem Supabase configurado, o servidor guarda tudo em `server/data/db.json`, o que basta para testar.

**3. App de PC (opcional)**

```bash
cd web && npm run build    # o servidor passa a entregar o front em http://127.0.0.1:4000
cd ../desktop
npm install
npm run dev                # janela nativa apontando para http://127.0.0.1:4000
```

Para testar o app de PC, use `APP_URL=http://127.0.0.1:4000` no `server/.env`. O endereço padrão do servidor fica em `desktop/shell/index.html` (`DEFAULT_SERVER`).

### Variáveis de ambiente

Ficam em `server/.env` (modelo em [`server/.env.example`](server/.env.example)):

| Variável | Para que serve |
| --- | --- |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Credenciais do app no painel do Spotify (obrigatórias) |
| `SPOTIFY_REDIRECT_URI` | Callback do login; em dev, `http://127.0.0.1:4000/auth/callback` |
| `APP_URL` | Para onde o login volta no fim: o Vite em dev, a URL do próprio servidor em produção |
| `PORT` | Porta do servidor (padrão `4000`) |
| `SESSION_SECRET` | Segredo que assina a sessão. Use uma string longa e aleatória |
| `TOKEN_ENCRYPTION_KEY` | Chave de 32 bytes que criptografa os tokens no banco. Sem ela, os tokens ficam em texto puro (o servidor avisa no log) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Liga o Supabase; sem elas, o servidor usa o JSON local |
| `MAX_LIKED_PER_USER` | Quantas curtidas ler por pessoa (padrão `500`) |

### Outros comandos

| Comando | Descrição |
| --- | --- |
| `npm start` (em `server/`) | Sobe o servidor sem o modo watch, como em produção |
| `npm test` (em `server/`) | Testes do servidor com `node --test`: mistura, votação, reações, chat, retomada e criptografia |
| `npm run build` (em `web/`) | Checa os tipos e gera o front de produção em `web/dist/`, que o servidor entrega |
| `npm run preview` (em `web/`) | Serve o build do front localmente |
| `npm run build` (em `desktop/`) | Gera o instalador `.exe`/`.msi` em `desktop/src-tauri/target/release/bundle/` |
| `npm run icons` (em `desktop/`) | Regera os ícones do app a partir de `web/public/icon.svg` |

---

## Documentação

- [docs/GUIA.md](docs/GUIA.md): deploy no seu servidor (HTTPS, WebSocket, pm2), SQL das tabelas do Supabase, segurança dos tokens e limites do Spotify.

---

## Autor

Desenvolvido por **[Guilherme](https://github.com/Guilhermee19)**.

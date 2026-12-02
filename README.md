# Radio Friends

A rádio 24h da sua galera: junta as **músicas curtidas** de cada amigo no Spotify numa mistura só, e toca **sincronizada** para todo mundo que estiver ouvindo, como uma Jam que nunca desliga.

```
radio-spotify-friends/
├── server/    Node (Express + Socket.io): login Spotify, mistura, relógio da rádio, sincronia
├── web/       React + Vite + framer-motion: o app (web)
└── desktop/   Tauri v2: o app instalável para PC (abre o mesmo front servido pelo server)
```

## Como funciona

1. Cada amigo entra com **Entrar com Spotify** (OAuth). O servidor guarda o token dele.
2. Alguém cria uma rádio e manda o link `/r/<código>`. Quem entra adiciona as próprias curtidas na mistura.
3. O **servidor** é o dono do relógio: ele sabe qual faixa está tocando e desde quando. A rádio continua tocando mesmo com todo mundo offline.
4. Quem aperta **Ouvir junto** recebe a faixa atual, já na posição certa. Quando a faixa acaba, o servidor manda a próxima para todos.
5. Quem está na rádio vota para pular (maioria de quem está online; o dono pula na hora) e manda reações em emoji que sobem na capa para todo mundo.
6. Cada rádio tem um **chat**: as últimas 50 mensagens ficam salvas junto com o estado da rádio (sobrevivem a restart), com limite de 300 caracteres e uma mensagem a cada 0,7s por pessoa.

Duas formas de tocar (o usuário escolhe no ícone de saída da barra de player):

| Modo | Como | Quando usar |
|---|---|---|
| **Neste navegador** | Spotify Web Playback SDK | Chrome/Edge/Firefox no PC |
| **Meu app do Spotify** | Spotify Connect: o servidor dá play no aparelho ativo (PC, celular, caixa de som) | No app desktop e no celular. Se o navegador não suportar, o app cai nesse modo sozinho |

A mistura (`server/src/radio/mixer.js`) reveza entre os membros (quem tem 30 curtidas toca tanto quanto quem tem 500) e dá ~25% de chance para músicas **em comum** (curtidas por 2+ amigos). Evita repetir as últimas 50.

## Rodando em dev

### 1. App no Spotify

1. Acesse https://developer.spotify.com/dashboard e crie um app.
2. Em **Redirect URIs** adicione: `http://127.0.0.1:4000/auth/callback`
   (o Spotify não aceita mais `localhost`; use `127.0.0.1` em dev e `https://` em produção).
3. Marque **Web API** e **Web Playback SDK**.
4. Em **User Management**, cadastre o e-mail da conta Spotify de cada amigo. Em modo de desenvolvimento só usuários cadastrados conseguem logar, e há um limite de usuários (veja o número atual no painel).

### 2. Servidor

```bash
cd server
cp .env.example .env     # preencha SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET
npm install
npm run dev              # http://127.0.0.1:4000
```

Sem Supabase configurado, tudo fica em `server/data/db.json`, o que basta para testar.

### 3. Front

```bash
cd web
npm install
npm run dev              # abra http://127.0.0.1:5173 (use 127.0.0.1, não localhost)
```

O Vite faz proxy de `/api`, `/auth` e `/socket.io` para o servidor.

### 4. Desktop (Tauri)

Precisa do Rust instalado (já está nesta máquina).

```bash
cd desktop
npm install
npm run dev              # abre a janela apontando para http://127.0.0.1:4000
npm run build            # gera o instalador .exe/.msi em src-tauri/target/release/bundle/
```

O app desktop é uma casca leve (~10 MB): ele abre a URL do seu servidor numa janela nativa. Front novo no servidor = app atualizado, sem reinstalar. O endereço padrão fica em `desktop/shell/index.html` (`DEFAULT_SERVER`); o usuário pode trocar em **Trocar servidor** na tela de abertura.

> Para testar o desktop em dev, rode o servidor com o front buildado (`cd web && npm run build`), porque é o servidor que entrega o front, e use `APP_URL=http://127.0.0.1:4000` no `.env`.

## Produção (servidor próprio)

Um processo Node serve tudo: API, socket e o front buildado.

```bash
cd web && npm ci && npm run build
cd ../server && npm ci --omit=dev
# .env de produção:
#   APP_URL=https://radio.seudominio.com
#   SPOTIFY_REDIRECT_URI=https://radio.seudominio.com/auth/callback
#   SESSION_SECRET=<string longa aleatória>
#   TOKEN_ENCRYPTION_KEY=<32 bytes em base64, ver server/.env.example>
#   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
npm start   # use pm2 ou systemd para manter de pé
```

Coloque um proxy reverso com HTTPS na frente (Caddy ou Nginx) e **libere WebSocket** (`Upgrade`/`Connection`). Exemplo com Caddy:

```
radio.seudominio.com {
  reverse_proxy 127.0.0.1:4000
}
```

Rode **uma instância só**: o relógio das rádios roda no processo (o estado é salvo no banco, mas duas instâncias tocariam cada uma a sua versão).

## Banco de dados (Supabase)

O servidor usa o Supabase quando `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` estão no `.env`. Crie as tabelas rodando este SQL **você mesmo** no SQL Editor do Supabase:

```sql
create table public.users (
  id               text primary key,          -- id do usuário no Spotify
  display_name     text not null,
  avatar_url       text,
  product          text,                      -- 'premium' | 'free'
  access_token     text not null,
  refresh_token    text not null,
  token_expires_at bigint not null,           -- epoch em ms
  created_at       timestamptz not null default now()
);

create table public.rooms (
  id         uuid primary key,
  code       text not null unique,
  name       text not null,
  owner_id   text not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.room_members (
  room_id   uuid not null references public.rooms(id) on delete cascade,
  user_id   text not null references public.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- Só o backend (service role) acessa. Sem policies = anon/authenticated não leem nada (protege os tokens).
alter table public.users        enable row level security;
alter table public.rooms        enable row level security;
alter table public.room_members enable row level security;

-- Estado de cada rádio (faixa atual, fila, histórico), para voltar do ponto certo após restart.
create table public.radio_state (
  room_id    uuid primary key references public.rooms(id) on delete cascade,
  state      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.radio_state enable row level security;
```

**Resultado esperado:** quatro tabelas em `public`, com RLS ligado e sem policies. Para conferir, suba o servidor e acesse `/api/health`: deve responder `"store":"supabase"`. Se o login falhar com `Supabase: ...` no log, confira se usou a **service role key** (não a anon) e se as tabelas estão no schema `public`.

> **Já criou as três primeiras tabelas antes?** Rode só o bloco de `radio_state`. Sem ela o app funciona, mas avisa no log e as rádios recomeçam do zero a cada restart.

### A rádio sobrevive a restart

A cada troca de faixa o servidor salva a faixa atual, o momento em que ela começou e a fila. Ao subir de novo, ele "avança o relógio" pela fila salva pelo tempo em que ficou fora. Se caiu às 14:00 e voltou às 14:07, a rádio volta na faixa que estaria tocando às 14:07, no segundo certo, como se nunca tivesse parado.

## Segurança dos tokens

Os tokens do Spotify de cada pessoa ficam no banco criptografados com AES-256-GCM, usando a `TOKEN_ENCRYPTION_KEY` do `.env`. Tokens antigos, gravados em texto puro, continuam funcionando e são criptografados na próxima renovação (em até 1h de uso). **Não perca a chave:** sem ela os tokens salvos não abrem, e cada pessoa precisa entrar com o Spotify de novo.

## Limites do Spotify (importante)

- **Premium**: tocar pelo SDK ou controlar o player via API só funciona para contas Premium. Quem é Free entra, vê a rádio e contribui com as curtidas, mas não toca sincronizado.
- **Jam oficial**: a API não deixa criar ou controlar a Jam do Spotify. Este app é uma "Jam própria".
- **Modo de desenvolvimento**: limite de usuários cadastrados à mão no painel. Abrir para o público exige aprovação do Spotify.
- **Nome**: as regras do Spotify para desenvolvedores não deixam usar "Spotify" no nome do produto. Por isso o app se chama **Radio Friends**.
- **App desktop**: o WebView do Windows pode não ter o DRM que o Web Playback SDK exige. Nesse caso o app passa sozinho para o modo "Meu app do Spotify".

## Próximos passos sugeridos

- Redis (ou lock no banco) para rodar várias instâncias do servidor.
- Rotação da `TOKEN_ENCRYPTION_KEY` (o formato `enc:v1:` já reserva espaço para uma v2).

- Filtros de mistura (energia, década, só em comum), usando gêneros dos artistas.
- Histórico "tocou na rádio" e "salvar nas minhas curtidas" com um clique.
- Atalhos de mídia e ícone na bandeja do sistema no app desktop.

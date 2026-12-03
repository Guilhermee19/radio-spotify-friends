# Guia técnico — Radio Friends

Detalhes de produção, banco de dados, segurança e limites do Spotify. Para rodar localmente, veja o [README](../README.md#como-rodar-localmente).

---

## Produção com Docker (VPS)

O `Dockerfile` builda o front e o servidor numa imagem só. O `docker-compose.yml` sobe o app e, opcionalmente, um Caddy com HTTPS automático.

```bash
git clone https://github.com/Guilhermee19/radio-spotify-friends.git
cd radio-spotify-friends
cp .env.production.example .env.production   # preencha DOMAIN, APP_URL, Spotify e as chaves
docker compose --profile caddy up -d --build  # app + Caddy nas portas 80/443
```

- Antes, aponte o domínio (registro A) para o IP da VPS e libere as portas 80 e 443 no firewall.
- Se a VPS já tem um proxy nas portas 80/443, suba sem `--profile caddy` e aponte o proxy para `127.0.0.1:4000`, liberando WebSocket.
- Sem Supabase, os dados ficam no volume `radio-data`, que sobrevive a rebuilds.
- Atualizar: `git pull && docker compose --profile caddy up -d --build`. Logs: `docker compose logs -f app`.

**Resultado esperado:** `https://SEU_DOMINIO/api/health` responde `{"ok":true,...}`.

## Produção (servidor próprio)

Um processo Node serve tudo: API, socket e o front buildado. Web e app de PC usam a mesma URL.

```bash
cd web && npm ci && npm run build
cd ../server && npm ci --omit=dev
npm start   # use pm2 ou systemd para manter de pé
```

`.env` de produção:

```bash
APP_URL=https://radio.seudominio.com
SPOTIFY_REDIRECT_URI=https://radio.seudominio.com/auth/callback
SESSION_SECRET=<string longa aleatória>
TOKEN_ENCRYPTION_KEY=<32 bytes em base64>
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

Gere a `TOKEN_ENCRYPTION_KEY` com:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Cadastre a nova `SPOTIFY_REDIRECT_URI` também no painel do Spotify.

### Proxy reverso

Coloque um proxy com HTTPS na frente (Caddy ou Nginx) e **libere WebSocket** (`Upgrade`/`Connection`). Com Caddy:

```
radio.seudominio.com {
  reverse_proxy 127.0.0.1:4000
}
```

### Uma instância só

O relógio das rádios roda dentro do processo. O estado é salvo no banco, mas duas instâncias tocariam cada uma a sua versão da rádio. Para escalar, é preciso Redis ou um lock no banco (está em "Em breve" no README).

### App de PC apontando para produção

Troque `DEFAULT_SERVER` em `desktop/shell/index.html` pela URL de produção antes de `npm run build` em `desktop/`. O usuário também pode trocar em **Trocar servidor** na tela de abertura do app.

---

## Login com Google e player embutido

No modo de desenvolvimento, o Spotify só deixa a Web API funcionar para até 5 contas cadastradas no painel. Para qualquer pessoa usar:

- **Entrar:** login com Google (`/auth/google/login`), que pede só nome e foto (`openid profile`). O id do usuário fica `google:<sub>`.
- **Curtidas:** a pessoa exporta do Spotify e envia o arquivo em **Suas curtidas do Spotify**. Serve o CSV do [Exportify](https://exportify.net), o `YourLibrary.json` da exportação de dados do Spotify ou links colados. O servidor acha os links das faixas (`library.js`) e busca nome, capa e duração com o token do próprio app (client credentials).
- **Áudio:** o [player embutido do Spotify](https://developer.spotify.com/documentation/embeds/references/iframe-api) (`web/src/lib/embed.ts`) segue o relógio da rádio. Toca a faixa inteira para quem está logado no Spotify naquele navegador. Deslogado, toca 30 s de prévia e o app avisa.

Contas Spotify (as 5 cadastradas) continuam funcionando como antes pelo `/auth/login`.

**Configurar o Google:** no [Google Cloud Console](https://console.cloud.google.com/apis/credentials), crie um **ID do cliente OAuth** do tipo **Aplicativo da Web** e cadastre o redirect `https://SUA_API/auth/google/callback` (em dev, `http://127.0.0.1:4000/auth/google/callback`). Na **tela de consentimento**, publique o app ("Em produção"): com os escopos `openid profile`, não é preciso verificação. Preencha `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI` no `.env`.

**Proxy:** o arquivo de curtidas pode ter alguns MB. No Nginx, use `client_max_body_size 16m;` no site da API.

## Banco de dados (Supabase)

O servidor usa o Supabase quando `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` estão no `.env`. Crie as tabelas rodando este SQL **você mesmo** no SQL Editor do Supabase:

```sql
create table public.users (
  id               text primary key,          -- id do usuário no Spotify
  display_name     text not null,
  avatar_url       text,
  product          text,                      -- 'premium' | 'free'
  access_token     text not null,             -- criptografado (enc:v1:...)
  refresh_token    text not null,             -- criptografado (enc:v1:...)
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

-- Estado de cada rádio (faixa atual, fila, histórico e chat), para voltar do ponto certo após restart.
create table public.radio_state (
  room_id    uuid primary key references public.rooms(id) on delete cascade,
  state      jsonb not null,
  updated_at timestamptz not null default now()
);

-- Só o backend (service role) acessa. Sem policies = anon/authenticated não leem nada (protege os tokens).
alter table public.users        enable row level security;
alter table public.rooms        enable row level security;
alter table public.room_members enable row level security;
alter table public.radio_state  enable row level security;
```

Para o login com Google e as curtidas importadas, rode também:

```sql
-- Contas Google não têm tokens do Spotify
alter table public.users alter column access_token drop not null;
alter table public.users alter column refresh_token drop not null;
alter table public.users alter column token_expires_at drop not null;

-- Curtidas importadas por arquivo
create table public.user_tracks (
  user_id    text primary key references public.users(id) on delete cascade,
  tracks     jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.user_tracks enable row level security;
```

**Resultado esperado:** cinco tabelas em `public`, com RLS ligado e sem policies. Para conferir, suba o servidor e acesse `/api/health`: deve responder `"store":"supabase"`.

**Se der erro:** com `Supabase: ...` no log do login, confira se usou a **service role key** (não a anon) e se as tabelas estão no schema `public`. Sem a tabela `radio_state`, o app funciona, mas avisa no log e as rádios recomeçam do zero a cada restart.

### Como a rádio sobrevive a restart

A cada troca de faixa (e alguns segundos depois de mensagens no chat), o servidor salva em `radio_state` a faixa atual, o momento em que ela começou, a fila, o histórico e as últimas 50 mensagens. Ao subir de novo, ele "avança o relógio" pela fila salva pelo tempo em que ficou fora e retoma na faixa e no segundo em que a rádio estaria.

---

## Segurança dos tokens

- Os tokens do Spotify ficam no banco criptografados com **AES-256-GCM**, no formato `enc:v1:<iv>:<tag>:<dados>`. A camada fica em `server/src/store/index.js`: o resto do servidor só vê o token aberto, e o banco só vê o criptografado.
- Tokens antigos, gravados em texto puro, continuam funcionando e são criptografados na próxima renovação (em até 1 h de uso). Não precisa de migração.
- Sem `TOKEN_ENCRYPTION_KEY`, o servidor sobe e avisa no log. Com uma chave inválida, ele se recusa a subir.
- **Não perca a chave.** Sem ela, os tokens salvos não abrem e cada pessoa precisa entrar com o Spotify de novo.

---

## Limites do Spotify

- **Premium:** tocar pelo SDK ou controlar o player pela API só funciona para contas Premium. Quem é Free entra, vê a rádio e contribui com as curtidas, mas não toca sincronizado.
- **Jam oficial:** a API não deixa criar nem controlar a Jam do Spotify. Este app é uma "Jam própria".
- **Modo de desenvolvimento:** só entra quem estiver cadastrado à mão no painel, e há um limite de usuários. Abrir para o público exige aprovação do Spotify.
- **Nome:** as regras do Spotify para desenvolvedores não deixam usar "Spotify" no nome do produto. Por isso o app se chama **Radio Friends**.
- **App de PC:** o WebView do Windows pode não ter o DRM que o Web Playback SDK exige. Nesse caso, o app passa sozinho para o modo "Meu app do Spotify".

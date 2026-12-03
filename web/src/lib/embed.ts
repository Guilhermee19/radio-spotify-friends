// Player embutido do Spotify (iFrame API). Toca para qualquer pessoa logada no Spotify neste
// navegador, sem passar pela Web API: não esbarra no limite de usuários do app.
// Só toca a faixa inteira para quem está logado; deslogado, o Spotify toca 30 s de prévia.

type Update = { isPaused: boolean; isBuffering: boolean; duration: number; position: number };

type Controller = {
  loadUri(uri: string): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  destroy(): void;
  addListener(event: 'ready', cb: () => void): void;
  addListener(event: 'playback_update', cb: (e: { data: Update }) => void): void;
};

type IFrameApi = {
  createController(el: HTMLElement, opts: { uri: string; width: string; height: number }, cb: (c: Controller) => void): void;
};

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameApi) => void;
  }
}

// O script do Spotify conversa com o player pela janela em que foi carregado. Por isso cada
// janela (a página ou o miniplayer flutuante) carrega o seu.
const loading = new WeakMap<Window, Promise<IFrameApi>>();

function loadIframeApi(win: Window): Promise<IFrameApi> {
  let p = loading.get(win);
  if (!p) {
    p = new Promise((resolve, reject) => {
      win.onSpotifyIframeApiReady = resolve;
      const s = win.document.createElement('script');
      s.src = 'https://open.spotify.com/embed/iframe-api/v1';
      s.async = true;
      s.onerror = () => {
        loading.delete(win);
        reject(new Error('embed_load_failed'));
      };
      win.document.body.appendChild(s);
    });
    loading.set(win, p);
  }
  return p;
}

export type EmbedTrack = { uri: string; startedAt: number; durationMs: number };
export type EmbedStatus = { playing: boolean; preview: boolean };

const DRIFT_S = 3; // diferença tolerada para o relógio da rádio
const MAX_SEEKS = 5;
const WATCH_EVERY_MS = 1500;
const STUCK_MS = 4000; // sem a posição andar por esse tempo = parado
const RELOAD_AFTER_MS = 8000; // faixa nova que nem ficou pronta: carrega de novo

/**
 * Mantém o player embutido na faixa e no segundo da rádio. O player ignora o seek logo
 * no começo da faixa, então ele só é enviado depois que a faixa nova já está tocando.
 */
class EmbedSync {
  private ctrl: Controller | null = null;
  private loadedUri: string | null = null;
  private ready = false; // a faixa carregada já avisou que está pronta
  private target: EmbedTrack | null = null;
  private wantPlay = false;
  private seeks = 0;
  private lastSeekAt = 0;
  private now: () => number = Date.now;
  // Vigia: com a aba em segundo plano o navegador "economiza" o player e a troca de faixa
  // pode não começar a tocar. Se a posição não anda, manda tocar (ou carrega) de novo.
  private watch: number | null = null;
  private lastProgressAt = 0;
  private lastPos = -1;
  private loadedAt = 0;
  private userPaused = false; // pausou pelo próprio player do Spotify: o vigia respeita
  onStatus: (s: EmbedStatus) => void = () => {};

  async mount(el: HTMLElement, now: () => number) {
    this.now = now;
    const api = await loadIframeApi(el.ownerDocument.defaultView || window);
    if (!this.target || !el.isConnected) return;
    const uri = this.target.uri;
    api.createController(el, { uri, width: '100%', height: 80 }, (c) => {
      this.ctrl = c;
      this.loadedUri = uri;
      this.ready = false;
      c.addListener('ready', () => {
        this.ready = true;
        if (this.wantPlay) {
          this.lastProgressAt = Date.now();
          c.play();
        }
      });
      c.addListener('playback_update', (e) => this.onUpdate(e.data));
      this.follow(this.target); // a rádio pode ter trocado de faixa enquanto o player nascia
    });
  }

  /** Tira o player da tela (o vigia continua: ele volta a valer quando o player for montado de novo). */
  unmount() {
    this.ctrl?.destroy();
    this.ctrl = null;
    this.loadedUri = null;
  }

  /** Faixa que a rádio está tocando agora. */
  follow(track: EmbedTrack | null) {
    this.target = track;
    if (!track || !this.ctrl || track.uri === this.loadedUri) return;
    this.loadedUri = track.uri;
    this.ready = false;
    this.seeks = 0;
    this.loadedAt = Date.now();
    this.lastPos = -1;
    this.lastProgressAt = Date.now(); // tempo para a faixa nova começar antes de o vigia agir
    this.userPaused = false;
    this.ctrl.loadUri(track.uri); // o play vem no 'ready' da faixa nova: play() antes disso trava em 0:00
  }

  /** Chamar direto no clique: o navegador só deixa o primeiro play acontecer num gesto da pessoa. */
  start() {
    this.wantPlay = true;
    this.seeks = 0;
    this.userPaused = false;
    this.lastProgressAt = Date.now(); // dá um tempo para começar antes de o vigia agir
    if (this.ready) this.ctrl?.play(); // senão, toca no 'ready'
    this.startWatch();
  }

  stop() {
    this.wantPlay = false;
    this.stopWatch();
    this.ctrl?.pause();
  }

  private startWatch() {
    this.stopWatch();
    this.watch = window.setInterval(() => this.check(), WATCH_EVERY_MS);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  private stopWatch() {
    if (this.watch !== null) window.clearInterval(this.watch);
    this.watch = null;
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private onVisible = () => {
    if (!document.hidden) this.check();
  };

  /** Deveria estar tocando e não está: toca de novo, ou recarrega a faixa se ela nem ficou pronta. */
  private check() {
    if (!this.wantPlay || !this.ctrl || !this.target || this.userPaused) return;
    if (Date.now() - this.lastProgressAt < STUCK_MS) return;
    const expected = this.now() - this.target.startedAt;
    if (expected < 0 || expected > this.target.durationMs - 3000) return; // a rádio já vai trocar de faixa
    if (this.ready) {
      this.lastProgressAt = Date.now(); // espera o resultado antes de tentar de novo
      this.ctrl.play();
    } else if (Date.now() - this.loadedAt > RELOAD_AFTER_MS) {
      this.loadedUri = null;
      this.follow(this.target);
    }
  }

  private onUpdate(d: Update) {
    if (!this.wantPlay || !this.target) return;
    // Posição andando = tocando de verdade. Pausa no meio da faixa, depois de já ter tocado,
    // veio do botão do próprio player do Spotify (a troca de faixa reinicia a posição).
    if (!d.isPaused && d.position > this.lastPos) {
      this.lastProgressAt = Date.now();
      this.userPaused = false;
    } else if (d.isPaused && this.lastPos > 1000 && d.position > 1000 && d.position < d.duration - 2000) {
      this.userPaused = true;
    }
    this.lastPos = d.position;
    const preview = d.duration > 0 && d.duration <= 31_000 && this.target.durationMs > 45_000;
    this.onStatus({ playing: !d.isPaused, preview });
    if (!this.ready || d.isPaused || d.duration <= 0 || preview) return;

    const pos = d.position / 1000;
    const expected = (this.now() - this.target.startedAt) / 1000;
    if (Math.abs(pos - expected) < DRIFT_S) {
      this.seeks = 0; // em dia: libera novas correções se a aba dormir e atrasar depois
      return;
    }
    const tooEarly = pos < 0.4;
    const tooSoon = Date.now() - this.lastSeekAt < 1500;
    const nearEnd = expected > d.duration / 1000 - 2;
    if (tooEarly || tooSoon || nearEnd || expected < 0 || this.seeks >= MAX_SEEKS) return;
    this.seeks++;
    this.lastSeekAt = Date.now();
    this.ctrl?.seek(Math.round(expected));
  }
}

export const embed = new EmbedSync();

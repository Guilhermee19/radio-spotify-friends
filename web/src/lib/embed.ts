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

let loading: Promise<IFrameApi> | null = null;

function loadIframeApi(): Promise<IFrameApi> {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      window.onSpotifyIframeApiReady = resolve;
      const s = document.createElement('script');
      s.src = 'https://open.spotify.com/embed/iframe-api/v1';
      s.async = true;
      s.onerror = () => {
        loading = null;
        reject(new Error('embed_load_failed'));
      };
      document.body.appendChild(s);
    });
  }
  return loading;
}

export type EmbedTrack = { uri: string; startedAt: number; durationMs: number };
export type EmbedStatus = { playing: boolean; preview: boolean };

const DRIFT_S = 3; // diferença tolerada para o relógio da rádio
const MAX_SEEKS = 5;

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
  onStatus: (s: EmbedStatus) => void = () => {};

  async mount(el: HTMLElement, now: () => number) {
    this.now = now;
    const api = await loadIframeApi();
    if (!this.target || !el.isConnected) return;
    const uri = this.target.uri;
    api.createController(el, { uri, width: '100%', height: 80 }, (c) => {
      this.ctrl = c;
      this.loadedUri = uri;
      this.ready = false;
      c.addListener('ready', () => {
        this.ready = true;
        if (this.wantPlay) c.play();
      });
      c.addListener('playback_update', (e) => this.onUpdate(e.data));
      this.follow(this.target); // a rádio pode ter trocado de faixa enquanto o player nascia
    });
  }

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
    this.ctrl.loadUri(track.uri); // o play vem no 'ready' da faixa nova: play() antes disso trava em 0:00
  }

  /** Chamar direto no clique: o navegador só deixa o primeiro play acontecer num gesto da pessoa. */
  start() {
    this.wantPlay = true;
    this.seeks = 0;
    if (this.ready) this.ctrl?.play(); // senão, toca no 'ready'
  }

  stop() {
    this.wantPlay = false;
    this.ctrl?.pause();
  }

  private onUpdate(d: Update) {
    if (!this.wantPlay || !this.target) return;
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

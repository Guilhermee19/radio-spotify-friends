// Carrega o Spotify Web Playback SDK sob demanda (só quando alguém escolhe tocar no navegador).

export type SpotifyPlayer = {
  connect(): Promise<boolean>;
  disconnect(): void;
  pause(): Promise<void>;
  activateElement(): Promise<void>;
  setVolume(v: number): Promise<void>;
  addListener(event: string, cb: (payload: any) => void): void;
};

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: { Player: new (opts: Record<string, unknown>) => SpotifyPlayer };
  }
}

let loading: Promise<void> | null = null;

export function loadSpotifySdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      window.onSpotifyWebPlaybackSDKReady = () => resolve();
      const s = document.createElement('script');
      s.src = 'https://sdk.scdn.co/spotify-player.js';
      s.async = true;
      s.onerror = () => {
        loading = null;
        reject(new Error('sdk_load_failed'));
      };
      document.body.appendChild(s);
    });
  }
  return loading;
}

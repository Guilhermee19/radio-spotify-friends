import { Logo } from '../components/bits';

/** Página pública (abre sem login): exigida pelo Google para publicar o login com Google. */
export function Privacy() {
  return (
    <main className="legal">
      <article className="legal__card glass">
        <a href="/" className="legal__brand">
          <Logo size={28} /> Radio Friends
        </a>
        <h1>Política de privacidade</h1>
        <p className="muted small">Atualizada em 3 de dezembro de 2026</p>

        <p>
          O Radio Friends junta as músicas curtidas de um grupo de amigos numa rádio que toca sincronizada para todos.
          Esta página explica quais dados o app guarda e por quê.
        </p>

        <h2>O que guardamos</h2>
        <ul>
          <li>
            <b>Entrando com Google:</b> seu nome e sua foto de perfil, e um identificador da sua conta Google. Não pedimos
            nem guardamos seu e-mail.
          </li>
          <li>
            <b>Entrando com Spotify</b> (contas cadastradas no app): nome, foto, tipo de conta (Free ou Premium) e os
            tokens de acesso ao Spotify, guardados criptografados.
          </li>
          <li>
            <b>Suas curtidas:</b> a lista de músicas que você importa (ou que o app lê do seu Spotify), com nome, artista,
            capa e duração de cada uma.
          </li>
          <li>
            <b>Rádios:</b> as rádios que você cria ou em que entra, as últimas 50 mensagens do chat de cada rádio e o
            estado da reprodução (música atual e fila).
          </li>
        </ul>

        <h2>Para que usamos</h2>
        <p>
          Só para fazer o app funcionar: mostrar quem está na rádio, misturar as curtidas de todo mundo e tocar as músicas
          no mesmo segundo para todos. Não vendemos, não compartilhamos e não usamos seus dados para anúncios.
        </p>

        <h2>Quem vê</h2>
        <p>
          Cada rádio só aparece para quem criou e para quem entrou pelo link de convite. Os membros de uma rádio veem o
          nome, a foto e as músicas de cada um nessa rádio.
        </p>

        <h2>Serviços de terceiros</h2>
        <p>
          O login usa o Google ou o Spotify. As músicas tocam pelo player do Spotify, sujeito à política de privacidade do
          Spotify. Os dados ficam num servidor próprio do projeto.
        </p>

        <h2>Apagar seus dados</h2>
        <p>
          Para apagar sua conta e tudo o que está associado a ela, escreva para o e-mail de suporte que aparece na tela de
          login do Google deste app. Também dá para revogar o acesso a qualquer momento em{' '}
          <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
            myaccount.google.com/permissions
          </a>
          .
        </p>
      </article>
    </main>
  );
}

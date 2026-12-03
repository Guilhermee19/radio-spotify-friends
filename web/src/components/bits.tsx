import { AnimatePresence, motion } from "framer-motion";
import type { Member, User } from "../lib/types";

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1ed760" />
          <stop offset="1" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
      <circle
        cx="256"
        cy="256"
        r="200"
        fill="none"
        stroke="url(#lg)"
        strokeWidth="34"
        opacity=".3"
      />
      <circle
        cx="256"
        cy="256"
        r="126"
        fill="none"
        stroke="url(#lg)"
        strokeWidth="34"
        opacity=".65"
      />
      <circle cx="256" cy="256" r="58" fill="url(#lg)" />
    </svg>
  );
}

/** Foto do Google vem recortada em quadrado ("=s96-c"): pede a foto inteira, sem recorte. */
function fullPhoto(url: string) {
  return url.includes("googleusercontent.com")
    ? url.replace(/=s\d+(-c)?$/, "=s128")
    : url;
}

export function Avatar({
  user,
  size = 32,
  ring,
}: {
  user: Pick<User, "name" | "avatar">;
  size?: number;
  ring?: boolean;
}) {
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={`avatar ${ring ? "avatar--ring" : ""}`}
      // Canto quase reto: a foto aparece inteira, sem o arredondado comer os cantos.
      style={{ width: size, height: size, fontSize: size * 0.38, borderRadius: Math.max(2, Math.round(size * 0.12)) }}
      title={user.name}
    >
      {user.avatar ? (
        <img
          className="w-full h-full object-cover"
          src={fullPhoto(user.avatar)}
          alt=""
          loading="lazy"
        />
      ) : (
        initials
      )}
    </span>
  );
}

export function AvatarStack({
  users,
  max = 4,
  size = 26,
}: {
  users: Pick<User, "id" | "name" | "avatar">[];
  max?: number;
  size?: number;
}) {
  const shown = users.slice(0, max);
  const rest = users.length - shown.length;
  return (
    <span className="avatar-stack">
      {shown.map((u) => (
        <Avatar key={u.id} user={u} size={size} />
      ))}
      {rest > 0 && (
        <span
          className="avatar avatar--more"
          style={{ width: size, height: size, fontSize: size * 0.36, borderRadius: Math.max(2, Math.round(size * 0.12)) }}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}

export function Equalizer({
  active = true,
  size = 14,
}: {
  active?: boolean;
  size?: number;
}) {
  return (
    <span
      className={`eq ${active ? "eq--on" : ""}`}
      style={{ height: size }}
      aria-hidden
    >
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function Cover({
  src,
  alt,
  className = "",
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
}) {
  return (
    <div className={`cover ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        {src ? (
          <motion.img
            key={src}
            src={src}
            alt={alt}
            initial={{ opacity: 0, scale: 1.06, filter: "blur(12px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        ) : (
          <motion.div
            key="empty"
            className="cover__empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <Logo size={48} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Fundo ambiente: capa atual desfocada, à la Apple Music. */
export function Backdrop({ image }: { image: string | null | undefined }) {
  return (
    <div className="backdrop" aria-hidden>
      <div className="backdrop__orbs">
        <span />
        <span />
        <span />
      </div>
      <AnimatePresence>
        {image && (
          <motion.div
            key={image}
            className="backdrop__art"
            style={{ backgroundImage: `url(${image})` }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.55 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.6, ease: "easeInOut" }}
          />
        )}
      </AnimatePresence>
      <div className="backdrop__veil" />
    </div>
  );
}

export function likedByNames(ids: string[], members: Member[]) {
  return ids
    .map((id) => members.find((m) => m.id === id))
    .filter(Boolean) as Member[];
}

import { motion } from 'framer-motion';
import { SlidersHorizontal } from 'lucide-react';
import { useRadio } from '../lib/radio';
import type { MixFilter, RadioState, User } from '../lib/types';

const decadeLabel = (d: number) => (d >= 2000 ? `Anos ${d}` : `Anos ${String(d).slice(2)}`);

export function filterLabel(f: MixFilter) {
  return [f.common && 'Em comum', f.decade && decadeLabel(f.decade)].filter(Boolean).join(' · ');
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <motion.button
      className={`chip ${active ? 'is-active' : ''}`}
      onClick={onClick}
      whileTap={{ scale: 0.94 }}
      aria-pressed={active}
    >
      {children}
    </motion.button>
  );
}

/** Filtros da mistura. O dono escolhe; os outros veem qual está valendo. */
export function MixFilters({ state, me }: { state: RadioState; me: User }) {
  const { setFilter } = useRadio();
  const { filter, stats } = state;
  const filtered = filter.common || filter.decade !== null;

  if (state.room.ownerId !== me.id) {
    if (!filtered) return null;
    return (
      <p className="mix-filters mix-filters--readonly">
        <SlidersHorizontal size={14} /> Mistura: <strong>{filterLabel(filter)}</strong>
      </p>
    );
  }

  const decades = Object.entries(stats.decades)
    .map(([d, n]) => [Number(d), n] as const)
    .sort((a, b) => a[0] - b[0]);

  return (
    <div className="mix-filters" role="group" aria-label="Filtros da mistura">
      <span className="mix-filters__label">
        <SlidersHorizontal size={14} /> Mistura
      </span>
      <Chip active={!filtered} onClick={() => setFilter({ common: false, decade: null })}>
        Tudo
      </Chip>
      <Chip active={filter.common} onClick={() => setFilter({ ...filter, common: !filter.common })}>
        Em comum
      </Chip>
      {decades.map(([d, n]) => (
        <Chip
          key={d}
          active={filter.decade === d}
          onClick={() => setFilter({ ...filter, decade: filter.decade === d ? null : d })}
        >
          {decadeLabel(d)} <small>{n}</small>
        </Chip>
      ))}
    </div>
  );
}

import { useState } from 'react';
import { Star } from 'lucide-react';
import type { Stufe } from '@pruefung/core';
import { DRAGONS } from '../lib/dragons';
import { HUB_SANCTUARY_IMAGE, KINGDOM_ORDER, KINGDOMS } from '../lib/kingdoms';
import { getKingdomSummary } from '../lib/kingdomProgress';

interface Props {
  activeStufe: Stufe;
  progressVersion: number;
  onEnterKingdom: (stufe: Stufe) => void;
}

const SANCTUARY_MOTES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  x: `${(i * 5.9 + 3) % 94}%`,
  y: `${(i * 12.7 + 10) % 78}%`,
  size: `${2.2 + (i % 3) * 1.3}px`,
  dur: `${6.0 + (i % 5) * 1.4}s`,
  delay: `${-(i % 7) * 0.9}s`,
}));

/**
 * Modern full-viewport Dragon Character Select Arena.
 * All four real illustrated dragons stand full-height at identical balanced scale
 * directly over the sanctuary backdrop — click any dragon directly to enter its kingdom.
 */
export function DragonHub({
  activeStufe,
  progressVersion,
  onEnterKingdom,
}: Props) {
  const [hovered, setHovered] = useState<Stufe | null>(null);
  void progressVersion;
  void activeStufe;

  const summaries = KINGDOM_ORDER.map((id) => getKingdomSummary(id));
  const totalCompleted = summaries.reduce((s, k) => s + k.completedCount, 0);
  const totalStages = summaries.reduce((s, k) => s + k.totalStages, 0);
  const totalStars = summaries.reduce((s, k) => s + k.totalStars, 0);

  const activeAccent = hovered ? KINGDOMS[hovered].theme.accent : '#d8b66c';
  const hasHover = hovered !== null;

  return (
    <section
      className="dk-hub"
      aria-label="Dragon Kingdom"
      style={{ '--active-accent': activeAccent } as React.CSSProperties}
    >
      {/* Full-viewport painted sanctuary + hover-triggered kingdom world backdrops */}
      <div className="dk-hub__backdrops" aria-hidden="true">
        <img
          src={HUB_SANCTUARY_IMAGE}
          alt=""
          className={`dk-hub__backdrop dk-hub__backdrop--base ${!hasHover ? 'dk-hub__backdrop--active' : ''}`}
          referrerPolicy="no-referrer"
        />
        {KINGDOM_ORDER.map((id) => {
          const k = KINGDOMS[id];
          return (
            <img
              key={id}
              src={k.mapImage}
              alt=""
              className={`dk-hub__backdrop ${id === hovered ? 'dk-hub__backdrop--active' : ''}`}
              referrerPolicy="no-referrer"
            />
          );
        })}
        <div className="dk-hub__vignette" />
        <div className="dk-hub__floor-glow" />
      </div>

      {/* Subtle ambient drifting light motes */}
      <div className="dk-hub__motes" aria-hidden="true">
        {SANCTUARY_MOTES.map((m) => (
          <span
            key={m.id}
            className="dk-hub__mote"
            style={
              {
                left: m.x,
                top: m.y,
                width: m.size,
                height: m.size,
                animationDuration: m.dur,
                animationDelay: m.delay,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Minimal crisp top title & unboxed progress */}
      <header className="dk-hub__header">
        <div className="dk-hub__brand">
          <h1 className="dk-hub__title">Dragon Kingdom</h1>
          <p className="dk-hub__subtitle">Wähle deinen Drachen</p>
        </div>

        <p className="dk-hub__meta tabular-nums">
          <span>
            {totalCompleted}/{totalStages} Etappen
          </span>
          <span className="dk-hub__sep" aria-hidden="true">·</span>
          <span className="dk-hub__stars">
            <Star size={14} fill="#f2c45a" stroke="#f2c45a" aria-hidden="true" />
            {totalStars}
          </span>
        </p>
      </header>

      {/* Open Full-Bleed 4-Dragon Character Stage — Direct Click to Enter */}
      <div
        className={`dk-hub__lineup ${hasHover ? 'dk-hub__lineup--selecting' : ''}`}
        role="list"
        aria-label="Drachen auswählen"
      >
        {KINGDOM_ORDER.map((id, idx) => {
          const k = KINGDOMS[id];
          const d = DRAGONS[id];
          const summary = getKingdomSummary(id);
          const isFocused = hovered === id;
          const pct =
            summary.totalStages > 0
              ? Math.round((summary.completedCount / summary.totalStages) * 100)
              : 0;

          return (
            <button
              key={id}
              type="button"
              role="listitem"
              className={`dk-hero ${isFocused ? 'dk-hero--focused' : ''} ${id === 'A2' ? 'dk-hero--contrast' : ''} ${summary.isComplete ? 'dk-hero--complete' : ''}`}
              style={
                {
                  '--hero-accent': k.theme.accent,
                  '--hero-glow': d.glowHex,
                  '--hero-delay': `${-idx * 0.9}s`,
                } as React.CSSProperties
              }
              aria-label={`${d.name} (${id}) — ${k.name} betreten (${summary.completedCount} von ${summary.totalStages} Etappen)`}
              onMouseEnter={() => setHovered(id)}
              onMouseLeave={() => setHovered((curr) => (curr === id ? null : curr))}
              onFocus={() => setHovered(id)}
              onBlur={() => setHovered((curr) => (curr === id ? null : curr))}
              onClick={() => onEnterKingdom(id)}
            >
              {/* Soft vertical studio rim-light veil behind each hero */}
              <span className="dk-hero__beam" aria-hidden="true" />
              {/* Elemental radial backlight aura */}
              <span className="dk-hero__aura" aria-hidden="true" />

              {/* Huge, unclipped full-body dragon portrait (exact 3:4 RGBA) */}
              <span className="dk-hero__figure">
                <img
                  src={d.portrait}
                  alt={`${d.name} (${id})`}
                  className="dk-hero__img"
                  draggable={false}
                  referrerPolicy="no-referrer"
                />
                {/* Grounded contact shadow & glowing elemental ring right under sneakers */}
                <span className="dk-hero__pedestal" aria-hidden="true" />
              </span>

              {/* Clean, unboxed modern typography directly beneath the hero */}
              <span className="dk-hero__label">
                <span className="dk-hero__kicker tabular-nums">
                  <span className="dk-hero__code">{id}</span>
                  <span aria-hidden="true">·</span>
                  <span className="dk-hero__prog">
                    {summary.completedCount}/{summary.totalStages}
                  </span>
                </span>
                <span className="dk-hero__name">{d.name}</span>
                <span className="dk-hero__realm">{k.name}</span>
                <span className="dk-hero__bar" aria-hidden="true">
                  <span
                    className="dk-hero__bar-fill"
                    style={{ width: `${Math.max(pct, isFocused ? 100 : 0)}%`, opacity: pct > 0 ? 1 : isFocused ? 0.55 : 0.18 }}
                  />
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

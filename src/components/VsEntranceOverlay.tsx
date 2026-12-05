import { useEffect, useState } from 'react';
import { BOSSES } from '../data/grimoire';

interface VsEntranceOverlayProps {
  triggerId: number;
  bossIndex: number;
  playerName: string;
  reduceMotion?: boolean;
}

/** Stylized Mystic Hand-Seal Arbiter Portrait SVG for Left Slide-In Panel */
function ChallengerPortraitSvg() {
  return (
    <svg
      viewBox="0 0 260 280"
      className="vs-challenger-svg"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="mageHalo" cx="50%" cy="42%" r="48%">
          <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#3b82f6" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mageCloak" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1e3a8a" />
          <stop offset="55%" stopColor="#151936" />
          <stop offset="100%" stopColor="#090b18" />
        </linearGradient>
        <linearGradient id="goldTrim" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f8d47c" />
          <stop offset="100%" stopColor="#e0833a" />
        </linearGradient>
      </defs>

      {/* Radiant arcane sigil behind challenger */}
      <circle cx="130" cy="116" r="102" fill="url(#mageHalo)" />
      <circle cx="130" cy="116" r="78" stroke="#f5c86b" strokeOpacity="0.55" strokeWidth="1.8" strokeDasharray="8 6" />
      <circle cx="130" cy="116" r="58" stroke="#60a5fa" strokeOpacity="0.55" strokeWidth="1.4" />
      <polygon
        points="130,44 192,150 68,150"
        stroke="#f5c86b"
        strokeOpacity="0.35"
        strokeWidth="1.5"
        fill="none"
      />
      <polygon
        points="130,188 192,82 68,82"
        stroke="#60a5fa"
        strokeOpacity="0.35"
        strokeWidth="1.5"
        fill="none"
      />

      {/* Flowing ceremonial scarf */}
      <path
        d="M95 142 C60 154 32 184 18 228 L56 238 C72 204 88 184 114 168 Z"
        fill="#2563eb"
        fillOpacity="0.82"
        stroke="#93c5fd"
        strokeWidth="1.2"
      />

      {/* Hooded cloak shoulders & mantle */}
      <path
        d="M52 278 L72 174 C82 150 104 140 130 140 C156 140 178 150 188 174 L208 278 Z"
        fill="url(#mageCloak)"
        stroke="url(#goldTrim)"
        strokeWidth="2.4"
      />
      {/* Gold lapel V-trim */}
      <path
        d="M100 148 L130 202 L160 148"
        stroke="url(#goldTrim)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Hood & luminous eyes */}
      <path
        d="M90 132 C84 82 102 52 130 52 C158 52 176 82 170 132 C160 144 146 150 130 150 C114 150 100 144 90 132 Z"
        fill="#11162c"
        stroke="url(#goldTrim)"
        strokeWidth="2.2"
      />
      <path
        d="M104 114 C106 86 116 74 130 74 C144 74 154 86 156 114 C148 128 138 132 130 132 C122 132 112 128 104 114 Z"
        fill="#070912"
      />
      {/* Glowing golden-cyan determined eyes */}
      <path d="M113 102 L124 105 L115 108 Z" fill="#7dd3fc" />
      <path d="M147 102 L136 105 L145 108 Z" fill="#7dd3fc" />

      {/* Raised glowing sealing hands in foreground */}
      <g transform="translate(130, 214)">
        <circle cx="0" cy="0" r="24" fill="#38bdf8" fillOpacity="0.22" stroke="#f5c86b" strokeWidth="1.8" />
        <path d="M-8 10 L-8 -10 C-8 -14 -2 -14 -2 -10 V10" stroke="#fff6e5" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M2 10 L2 -12 C2 -16 8 -16 8 -12 V10" stroke="#fff6e5" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="0" cy="0" r="34" stroke="#60a5fa" strokeOpacity="0.5" strokeWidth="1.2" strokeDasharray="5 5" />
      </g>
    </svg>
  );
}

export function VsEntranceOverlay({
  triggerId,
  bossIndex,
  playerName,
  reduceMotion = false,
}: VsEntranceOverlayProps) {
  const [phase, setPhase] = useState<'hidden' | 'enter' | 'exit'>('hidden');

  useEffect(() => {
    if (triggerId <= 0) {
      setPhase('hidden');
      return;
    }

    setPhase('enter');
    // Split open right at 1.44s — synced with the 3D Boss tearing the Award Certificate at 1.54s!
    const exitTimer = window.setTimeout(() => setPhase('exit'), 1440);
    const hideTimer = window.setTimeout(() => setPhase('hidden'), 1840);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, [triggerId]);

  if (phase === 'hidden') return null;

  const boss = BOSSES[bossIndex] || BOSSES[0];

  return (
    <div className={`vs-overlay ${phase} ${reduceMotion ? 'reduced-motion' : ''}`} aria-hidden="true">
      {/* LEFT PANEL: Challenger slides in from the left */}
      <div className="vs-panel vs-left">
        <div className="vs-speedlines left" />
        <div className="vs-art-wrap left">
          <ChallengerPortraitSvg />
        </div>
        <div className="vs-meta left">
          <span className="vs-role-tag blue">CHALLENGER · 真相仲裁者</span>
          <div className="vs-char-name">{playerName || '結印法師'}</div>
          <div className="vs-char-sub">三印結界 · 雲林找到田</div>
        </div>
      </div>

      {/* RIGHT PANEL: Real Photo Boss slides in from the right */}
      <div
        className="vs-panel vs-right"
        style={{ '--boss-accent': boss.color } as React.CSSProperties}
      >
        <div className="vs-speedlines right" />
        <div className="vs-art-wrap right">
          <img
            src="./images/boss_portrait.png"
            alt={boss.nameZh}
            className="vs-boss-portrait"
          />
        </div>
        <div className="vs-meta right">
          <span className="vs-role-tag crimson">{boss.titleZh}</span>
          <div className="vs-char-name">{boss.nameZh}</div>
          <div className="vs-char-quote">{boss.quoteZh}</div>
        </div>
      </div>

      {/* CENTER GOLDEN CLASH EMBLEM */}
      <div className="vs-clash-badge">
        <div className="vs-clash-ring" />
        <span className="vs-clash-text">VS</span>
      </div>

      {/* BOTTOM STORY CHAPTER PREMISE RIBBON */}
      <div className="vs-story-ribbon">
        <span className="vs-story-chapter">{boss.chapterZh}</span>
        <span className="vs-story-text">{boss.storyPremise}</span>
      </div>
    </div>
  );
}

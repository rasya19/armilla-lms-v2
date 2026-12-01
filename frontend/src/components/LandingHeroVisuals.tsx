import React, { useEffect, useRef, useState } from 'react';
import type { ThemeKey } from './TenantThemeProvider';

type VantaInstance = {
  destroy?: () => void;
};

type VantaGlobeFactory = (options: Record<string, unknown>) => VantaInstance;

const VANTA_GLOBE_PALETTES: Record<ThemeKey, { backgroundColor: number; color: number; color2: number }> = {
  ocean: { backgroundColor: 0xf0f9ff, color: 0x0284c7, color2: 0x0f172a },
  emerald: { backgroundColor: 0xf0f9ff, color: 0x0284c7, color2: 0x0f172a },
  sunset: { backgroundColor: 0xf0f9ff, color: 0x0284c7, color2: 0x0f172a },
  violet: { backgroundColor: 0xf0f9ff, color: 0x0284c7, color2: 0x0f172a },
  dark: { backgroundColor: 0x081222, color: 0x38bdf8, color2: 0xe2e8f0 },
};

export const HeroVantaBackground: React.FC<{ theme: ThemeKey }> = ({ theme }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [eligible, setEligible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const desktopQuery = window.matchMedia('(min-width: 768px)');
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const evaluate = () => {
      setEligible(desktopQuery.matches && !motionQuery.matches);
    };

    evaluate();
    desktopQuery.addEventListener('change', evaluate);
    motionQuery.addEventListener('change', evaluate);
    return () => {
      desktopQuery.removeEventListener('change', evaluate);
      motionQuery.removeEventListener('change', evaluate);
    };
  }, []);

  useEffect(() => {
    if (!eligible || !containerRef.current) return;

    let cancelled = false;
    let vantaEffect: VantaInstance | null = null;
    const hostEl = containerRef.current;
    const palette = VANTA_GLOBE_PALETTES[theme];

    void (async () => {
      try {
        const threeMod = await import('three');
        // Vanta 0.5.x reads window.THREE and references THREE.VertexColors (boolean true in modern Three.js)
        const THREE = {
          ...threeMod,
          VertexColors: true,
        };
        (window as unknown as { THREE?: unknown }).THREE = THREE;

        const vantaGlobeMod = await import('vanta/dist/vanta.globe.min');
        if (cancelled || !hostEl) return;

        const rawFactory = (vantaGlobeMod as { default?: unknown }).default ?? vantaGlobeMod;
        const createGlobe = typeof rawFactory === 'function' ? (rawFactory as VantaGlobeFactory) : null;
        if (!createGlobe) return;

        vantaEffect = createGlobe({
          el: hostEl,
          THREE,
          mouseControls: true,
          touchControls: false,
          gyroControls: false,
          minHeight: 200.0,
          minWidth: 200.0,
          scale: 1.0,
          scaleMobile: 1.0,
          size: 1.0,
          backgroundColor: palette.backgroundColor,
          backgroundAlpha: 0.0,
          color: palette.color,
          color2: palette.color2,
        });
      } catch {
        // Fallback silently to CSS hero grid/gradient if WebGL is unavailable
      }
    })();

    return () => {
      cancelled = true;
      try {
        vantaEffect?.destroy?.();
      } catch {
        // Ignore teardown errors on rapid unmount
      }
      vantaEffect = null;
    };
  }, [eligible, theme]);

  if (!eligible) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-hidden opacity-45"
    />
  );
};

export const HeroGrowthVisual: React.FC = () => (
  <svg
    viewBox="0 0 360 190"
    fill="none"
    className="h-full w-full overflow-visible"
    role="img"
    aria-label="Ilustrasi vektor pertumbuhan dan orbit pembelajaran digital SIPUT PKBM"
  >
    <defs>
      <linearGradient id="siputGrowthLine" x1="48" y1="138" x2="292" y2="44" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0284c7" />
        <stop offset="55%" stopColor="#38bdf8" />
        <stop offset="100%" stopColor="#f59e0b" />
      </linearGradient>
      <linearGradient id="siputBarSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#0284c7" stopOpacity="0.65" />
      </linearGradient>
      <linearGradient id="siputBarNavy" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#0284c7" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#0f172a" stopOpacity="0.72" />
      </linearGradient>
      <linearGradient id="siputBarAmber" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.98" />
        <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.82" />
      </linearGradient>
    </defs>

    {/* Transparent orbital rings */}
    <g opacity="0.7">
      <ellipse
        cx="180"
        cy="96"
        rx="132"
        ry="52"
        transform="rotate(-11 180 96)"
        stroke="#0284c7"
        strokeOpacity="0.24"
        strokeWidth="1.5"
        strokeDasharray="6 6"
      >
        <animate attributeName="stroke-dashoffset" from="0" to="-48" dur="14s" repeatCount="indefinite" />
      </ellipse>
      <ellipse
        cx="180"
        cy="96"
        rx="96"
        ry="36"
        transform="rotate(9 180 96)"
        stroke="#f59e0b"
        strokeOpacity="0.32"
        strokeWidth="1.25"
        strokeDasharray="4 6"
      >
        <animate attributeName="stroke-dashoffset" from="0" to="40" dur="12s" repeatCount="indefinite" />
      </ellipse>
    </g>

    {/* Subtle baseline & reference grid lines */}
    <line x1="56" y1="146" x2="304" y2="146" stroke="#0f172a" strokeOpacity="0.18" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="68" y1="114" x2="292" y2="114" stroke="#0284c7" strokeOpacity="0.12" strokeWidth="1" strokeDasharray="3 4" />
    <line x1="68" y1="82" x2="292" y2="82" stroke="#0284c7" strokeOpacity="0.12" strokeWidth="1" strokeDasharray="3 4" />

    {/* Transparent animated growth bars */}
    <rect x="86" y="108" width="22" height="38" rx="6" fill="url(#siputBarSky)">
      <animate attributeName="height" values="30;40;30" dur="4.2s" repeatCount="indefinite" />
      <animate attributeName="y" values="116;106;116" dur="4.2s" repeatCount="indefinite" />
    </rect>
    <rect x="128" y="92" width="22" height="54" rx="6" fill="url(#siputBarNavy)">
      <animate attributeName="height" values="46;58;46" dur="4.6s" repeatCount="indefinite" />
      <animate attributeName="y" values="100;88;100" dur="4.6s" repeatCount="indefinite" />
    </rect>
    <rect x="170" y="76" width="22" height="70" rx="6" fill="url(#siputBarSky)">
      <animate attributeName="height" values="62;74;62" dur="4.0s" repeatCount="indefinite" />
      <animate attributeName="y" values="84;72;84" dur="4.0s" repeatCount="indefinite" />
    </rect>
    <rect x="212" y="60" width="22" height="86" rx="6" fill="url(#siputBarNavy)">
      <animate attributeName="height" values="76;90;76" dur="4.8s" repeatCount="indefinite" />
      <animate attributeName="y" values="70;56;70" dur="4.8s" repeatCount="indefinite" />
    </rect>
    <rect x="254" y="42" width="22" height="104" rx="6" fill="url(#siputBarAmber)">
      <animate attributeName="height" values="94;108;94" dur="3.8s" repeatCount="indefinite" />
      <animate attributeName="y" values="52;38;52" dur="3.8s" repeatCount="indefinite" />
    </rect>

    {/* Rising digital learning trajectory curve */}
    <path
      d="M64 134 C 110 128, 138 102, 181 84 C 216 69, 246 58, 286 38"
      stroke="url(#siputGrowthLine)"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeDasharray="300"
      strokeDashoffset="0"
    >
      <animate attributeName="stroke-dashoffset" values="300;0;0" keyTimes="0;0.35;1" dur="5.5s" repeatCount="indefinite" />
    </path>

    {/* Milestone nodes along trajectory */}
    <circle cx="97" cy="116" r="4" fill="#ffffff" stroke="#0284c7" strokeWidth="2.5" />
    <circle cx="181" cy="84" r="4.5" fill="#ffffff" stroke="#0284c7" strokeWidth="2.5" />
    <g>
      <circle cx="286" cy="38" r="10" fill="#f59e0b" fillOpacity="0.22">
        <animate attributeName="r" values="7;13;7" dur="2.6s" repeatCount="indefinite" />
        <animate attributeName="fill-opacity" values="0.32;0.08;0.32" dur="2.6s" repeatCount="indefinite" />
      </circle>
      <circle cx="286" cy="38" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
    </g>

    {/* Orbiting digital learning nodes (pure transparent vector) */}
    <g>
      <animateTransform
        attributeName="transform"
        type="translate"
        values="0,0; 0,-6; 0,0"
        dur="4.4s"
        repeatCount="indefinite"
      />
      <circle cx="62" cy="54" r="12" fill="#0284c7" fillOpacity="0.14" stroke="#0284c7" strokeOpacity="0.38" strokeWidth="1.5" />
      <circle cx="62" cy="54" r="4.5" fill="#0284c7" />
    </g>
    <g>
      <animateTransform
        attributeName="transform"
        type="translate"
        values="0,0; 0,5; 0,0"
        dur="5s"
        repeatCount="indefinite"
      />
      <circle cx="308" cy="112" r="10" fill="#f59e0b" fillOpacity="0.16" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="1.5" />
      <circle cx="308" cy="112" r="3.8" fill="#f59e0b" />
    </g>
  </svg>
);

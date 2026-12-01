import React, { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ThemeKey } from './TenantThemeProvider';

type VantaInstance = {
  destroy?: () => void;
};

type VantaNetFactory = (options: Record<string, unknown>) => VantaInstance;

const VANTA_THEME_PALETTES: Record<ThemeKey, { backgroundColor: number; color: number; opacityClass: string }> = {
  ocean: { backgroundColor: 0xf0f9ff, color: 0x0284c7, opacityClass: 'opacity-45' },
  emerald: { backgroundColor: 0xecfdf5, color: 0x059669, opacityClass: 'opacity-40' },
  sunset: { backgroundColor: 0xfdf4ff, color: 0x9333ea, opacityClass: 'opacity-35' },
  violet: { backgroundColor: 0xeef2ff, color: 0x4f46e5, opacityClass: 'opacity-40' },
  dark: { backgroundColor: 0x081222, color: 0x38bdf8, opacityClass: 'opacity-50' },
};

/**
 * Lightweight vector Lottie animation (Bodymovin v5.7.4) depicting a digital
 * education & growth dashboard: floating panel, animated rising progress bars,
 * orbiting milestone spark, and gentle floating study card.
 */
const HERO_GROWTH_LOTTIE_DATA = {
  v: '5.7.4',
  fr: 60,
  ip: 0,
  op: 180,
  w: 320,
  h: 190,
  nm: 'SiputGrowthDashboard',
  ddd: 0,
  assets: [],
  layers: [
    // 1. Soft pulsing ambient halo behind dashboard
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: 'AmbientHalo',
      sr: 1,
      ks: {
        o: {
          a: 1,
          k: [
            { t: 0, s: [24], e: [42] },
            { t: 90, s: [42], e: [24] },
            { t: 180, s: [24] },
          ],
        },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [160, 96, 0] },
        a: { a: 0, k: [0, 0, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [94, 94, 100], e: [104, 104, 100] },
            { t: 90, s: [104, 104, 100], e: [94, 94, 100] },
            { t: 180, s: [94, 94, 100] },
          ],
        },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [168, 168] }, nm: 'HaloCircle' },
            { ty: 'fl', c: { a: 0, k: [0.22, 0.74, 0.97, 1] }, o: { a: 0, k: 38 }, r: 1, nm: 'HaloFill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'HaloGroup',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
    // 2. Main floating digital dashboard card
    {
      ddd: 0,
      ind: 2,
      ty: 4,
      nm: 'DashboardCard',
      sr: 1,
      ks: {
        o: { a: 0, k: 96 },
        r: { a: 0, k: 0 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [148, 98, 0], e: [148, 92, 0] },
            { t: 90, s: [148, 92, 0], e: [148, 98, 0] },
            { t: 180, s: [148, 98, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [176, 114] }, r: { a: 0, k: 16 }, nm: 'CardRect' },
            { ty: 'fl', c: { a: 0, k: [1, 1, 1, 1] }, o: { a: 0, k: 92 }, r: 1, nm: 'CardFill' },
            { ty: 'st', c: { a: 0, k: [0.01, 0.52, 0.78, 1] }, o: { a: 0, k: 24 }, w: { a: 0, k: 2 }, lc: 2, lj: 2, nm: 'CardStroke' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'CardBase',
        },
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [-28, -38] }, s: { a: 0, k: [88, 8] }, r: { a: 0, k: 4 }, nm: 'HeaderBar' },
            { ty: 'fl', c: { a: 0, k: [0.01, 0.52, 0.78, 1] }, o: { a: 0, k: 22 }, r: 1, nm: 'HeaderFill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'HeaderLine',
        },
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [56, -38] }, s: { a: 0, k: [9, 9] }, nm: 'Dot1' },
            { ty: 'fl', c: { a: 0, k: [0.96, 0.62, 0.04, 1] }, o: { a: 0, k: 95 }, r: 1, nm: 'Dot1Fill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'StatusDot',
        },
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 38] }, s: { a: 0, k: [144, 3] }, r: { a: 0, k: 2 }, nm: 'AxisLine' },
            { ty: 'fl', c: { a: 0, k: [0.58, 0.64, 0.72, 1] }, o: { a: 0, k: 30 }, r: 1, nm: 'AxisFill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'Baseline',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
    // 3. Growth Bar 1 (Sky)
    {
      ddd: 0,
      ind: 3,
      ty: 4,
      nm: 'Bar1',
      sr: 1,
      parent: 2,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [-48, 34, 0] },
        a: { a: 0, k: [0, 15, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [100, 68, 100], e: [100, 105, 100] },
            { t: 75, s: [100, 105, 100], e: [100, 68, 100] },
            { t: 180, s: [100, 68, 100] },
          ],
        },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [20, 30] }, r: { a: 0, k: 6 }, nm: 'B1' },
            { ty: 'fl', c: { a: 0, k: [0.22, 0.74, 0.97, 1] }, o: { a: 0, k: 92 }, r: 1, nm: 'B1Fill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'Bar1Group',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
    // 4. Growth Bar 2 (Deep Sky)
    {
      ddd: 0,
      ind: 4,
      ty: 4,
      nm: 'Bar2',
      sr: 1,
      parent: 2,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [-16, 34, 0] },
        a: { a: 0, k: [0, 21, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [100, 74, 100], e: [100, 108, 100] },
            { t: 90, s: [100, 108, 100], e: [100, 74, 100] },
            { t: 180, s: [100, 74, 100] },
          ],
        },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [20, 42] }, r: { a: 0, k: 6 }, nm: 'B2' },
            { ty: 'fl', c: { a: 0, k: [0.01, 0.52, 0.78, 1] }, o: { a: 0, k: 95 }, r: 1, nm: 'B2Fill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'Bar2Group',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
    // 5. Growth Bar 3 (Teal)
    {
      ddd: 0,
      ind: 5,
      ty: 4,
      nm: 'Bar3',
      sr: 1,
      parent: 2,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [16, 34, 0] },
        a: { a: 0, k: [0, 27, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [100, 78, 100], e: [100, 108, 100] },
            { t: 105, s: [100, 108, 100], e: [100, 78, 100] },
            { t: 180, s: [100, 78, 100] },
          ],
        },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [20, 54] }, r: { a: 0, k: 6 }, nm: 'B3' },
            { ty: 'fl', c: { a: 0, k: [0.05, 0.65, 0.6, 1] }, o: { a: 0, k: 95 }, r: 1, nm: 'B3Fill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'Bar3Group',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
    // 6. Growth Bar 4 (Amber Highlight)
    {
      ddd: 0,
      ind: 6,
      ty: 4,
      nm: 'Bar4',
      sr: 1,
      parent: 2,
      ks: {
        o: { a: 0, k: 100 },
        r: { a: 0, k: 0 },
        p: { a: 0, k: [48, 34, 0] },
        a: { a: 0, k: [0, 32, 0] },
        s: {
          a: 1,
          k: [
            { t: 0, s: [100, 82, 100], e: [100, 110, 100] },
            { t: 120, s: [100, 110, 100], e: [100, 82, 100] },
            { t: 180, s: [100, 82, 100] },
          ],
        },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [20, 64] }, r: { a: 0, k: 6 }, nm: 'B4' },
            { ty: 'fl', c: { a: 0, k: [0.96, 0.62, 0.04, 1] }, o: { a: 0, k: 98 }, r: 1, nm: 'B4Fill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'Bar4Group',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
    // 7. Floating secondary module/book badge on the right
    {
      ddd: 0,
      ind: 7,
      ty: 4,
      nm: 'FloatingModuleTile',
      sr: 1,
      ks: {
        o: { a: 0, k: 98 },
        r: {
          a: 1,
          k: [
            { t: 0, s: [-3], e: [3] },
            { t: 90, s: [3], e: [-3] },
            { t: 180, s: [-3] },
          ],
        },
        p: {
          a: 1,
          k: [
            { t: 0, s: [256, 70, 0], e: [256, 60, 0] },
            { t: 90, s: [256, 60, 0], e: [256, 70, 0] },
            { t: 180, s: [256, 70, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [58, 52] }, r: { a: 0, k: 13 }, nm: 'TileRect' },
            { ty: 'fl', c: { a: 0, k: [1, 1, 1, 1] }, o: { a: 0, k: 94 }, r: 1, nm: 'TileFill' },
            { ty: 'st', c: { a: 0, k: [0.96, 0.62, 0.04, 1] }, o: { a: 0, k: 45 }, w: { a: 0, k: 2 }, lc: 2, lj: 2, nm: 'TileStroke' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'TileBase',
        },
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [0, -7] }, s: { a: 0, k: [18, 18] }, nm: 'BadgeOrb' },
            { ty: 'fl', c: { a: 0, k: [0.96, 0.62, 0.04, 1] }, o: { a: 0, k: 95 }, r: 1, nm: 'BadgeFill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'BadgeCircle',
        },
        {
          ty: 'gr',
          it: [
            { ty: 'rc', p: { a: 0, k: [0, 12] }, s: { a: 0, k: [32, 6] }, r: { a: 0, k: 3 }, nm: 'TileLine' },
            { ty: 'fl', c: { a: 0, k: [0.01, 0.52, 0.78, 1] }, o: { a: 0, k: 50 }, r: 1, nm: 'TileLineFill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'TileCaption',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
    // 8. Floating learning spark dot top-left
    {
      ddd: 0,
      ind: 8,
      ty: 4,
      nm: 'SparkNode',
      sr: 1,
      ks: {
        o: {
          a: 1,
          k: [
            { t: 0, s: [55], e: [100] },
            { t: 90, s: [100], e: [55] },
            { t: 180, s: [55] },
          ],
        },
        r: { a: 0, k: 0 },
        p: {
          a: 1,
          k: [
            { t: 0, s: [50, 56, 0], e: [50, 48, 0] },
            { t: 90, s: [50, 48, 0], e: [50, 56, 0] },
            { t: 180, s: [50, 56, 0] },
          ],
        },
        a: { a: 0, k: [0, 0, 0] },
        s: { a: 0, k: [100, 100, 100] },
      },
      shapes: [
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [18, 18] }, nm: 'SparkOuter' },
            { ty: 'fl', c: { a: 0, k: [0.01, 0.52, 0.78, 1] }, o: { a: 0, k: 22 }, r: 1, nm: 'SparkOuterFill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'SparkOuterGroup',
        },
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [8, 8] }, nm: 'SparkCore' },
            { ty: 'fl', c: { a: 0, k: [0.01, 0.52, 0.78, 1] }, o: { a: 0, k: 90 }, r: 1, nm: 'SparkCoreFill' },
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
          nm: 'SparkCoreGroup',
        },
      ],
      ip: 0,
      op: 180,
      st: 0,
    },
  ],
} as const;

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
    let effect: VantaInstance | null = null;
    const hostEl = containerRef.current;
    const palette = VANTA_THEME_PALETTES[theme];

    void (async () => {
      try {
        const [threeMod, vantaNetMod] = await Promise.all([
          import('three'),
          import('vanta/dist/vanta.net.min'),
        ]);
        if (cancelled || !hostEl) return;

        // Vanta 0.5.x references THREE.VertexColors which was replaced by boolean true in newer Three.js
        const threeCompat = {
          ...threeMod,
          VertexColors: true,
        };

        const rawFactory = (vantaNetMod as { default?: unknown }).default ?? vantaNetMod;
        const createNet = typeof rawFactory === 'function' ? (rawFactory as VantaNetFactory) : null;
        if (!createNet) return;

        effect = createNet({
          el: hostEl,
          THREE: threeCompat,
          mouseControls: true,
          touchControls: false,
          gyroControls: false,
          minHeight: 200,
          minWidth: 200,
          scale: 1,
          scaleMobile: 1,
          color: palette.color,
          backgroundColor: palette.backgroundColor,
          points: 9,
          maxDistance: 21,
          spacing: 18,
          showDots: true,
        });
      } catch {
        // Fallback silently to existing CSS hero grid/gradient if WebGL is unavailable
      }
    })();

    return () => {
      cancelled = true;
      try {
        effect?.destroy?.();
      } catch {
        // Ignore teardown errors on rapid unmount
      }
      effect = null;
    };
  }, [eligible, theme]);

  if (!eligible) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-0 transition-opacity duration-500 ${VANTA_THEME_PALETTES[theme].opacityClass}`}
    />
  );
};

const HeroGrowthFallbackSvg: React.FC = () => (
  <svg
    viewBox="0 0 320 190"
    className="h-full w-full"
    role="img"
    aria-label="Ilustrasi pertumbuhan pembelajaran digital SIPUT PKBM"
  >
    <circle cx="160" cy="96" r="76" fill="#38bdf8" fillOpacity="0.16" />
    <rect x="60" y="40" width="176" height="114" rx="16" fill="#ffffff" fillOpacity="0.92" stroke="#0284c7" strokeOpacity="0.24" strokeWidth="2" />
    <rect x="76" y="54" width="88" height="8" rx="4" fill="#0284c7" fillOpacity="0.22" />
    <circle cx="204" cy="58" r="4.5" fill="#f59e0b" />
    <rect x="76" y="132" width="144" height="3" rx="1.5" fill="#94a3b8" fillOpacity="0.3" />
    <rect x="90" y="102" width="20" height="30" rx="6" fill="#38bdf8" />
    <rect x="122" y="90" width="20" height="42" rx="6" fill="#0284c7" />
    <rect x="154" y="78" width="20" height="54" rx="6" fill="#0d9488" />
    <rect x="186" y="68" width="20" height="64" rx="6" fill="#f59e0b" />
    <rect x="227" y="42" width="58" height="52" rx="13" fill="#ffffff" fillOpacity="0.94" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="2" />
    <circle cx="256" cy="61" r="9" fill="#f59e0b" />
    <rect x="240" y="77" width="32" height="6" rx="3" fill="#0284c7" fillOpacity="0.5" />
    <circle cx="50" cy="54" r="9" fill="#0284c7" fillOpacity="0.2" />
    <circle cx="50" cy="54" r="4" fill="#0284c7" />
  </svg>
);

class LottieErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

type LottieLightComponent = React.ComponentType<{
  src: object;
  autoplay?: boolean;
  loop?: boolean;
  className?: string;
}>;

export const HeroGrowthLottie: React.FC = () => {
  const [LottieComp, setLottieComp] = useState<LottieLightComponent | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    let active = true;
    void import('lottie-react')
      .then((mod) => {
        if (!active) return;
        const Comp = (mod.LottieLight ?? mod.Lottie) as LottieLightComponent | undefined;
        if (Comp) setLottieComp(() => Comp);
      })
      .catch(() => {
        // Keep lightweight SVG fallback if dynamic import fails offline
      });
    return () => {
      active = false;
    };
  }, [reducedMotion]);

  if (reducedMotion || !LottieComp) {
    return <HeroGrowthFallbackSvg />;
  }

  return (
    <LottieErrorBoundary fallback={<HeroGrowthFallbackSvg />}>
      <LottieComp
        src={HERO_GROWTH_LOTTIE_DATA}
        autoplay
        loop
        className="h-full w-full"
      />
    </LottieErrorBoundary>
  );
};

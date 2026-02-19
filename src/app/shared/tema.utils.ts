import { Tema } from './interfaces';

// ─── Temas predefinidos ───────────────────────────────────────────────────────

export const TEMAS: Tema[] = [
  {
    id: 'oscuro',
    nombre: 'Oscuro',
    bg: '#0a0a0a',
    accentHex: '#a855f7',
    accentRgb: '168, 85, 247',
    glow1: 'rgba(236, 72, 153, 0.10)',
    glow2: 'rgba(6, 182, 212, 0.10)',
    glow3: 'rgba(168, 85, 247, 0.08)',
  },
  {
    id: 'indigo',
    nombre: 'Índigo',
    bg: '#07080f',
    accentHex: '#6366f1',
    accentRgb: '99, 102, 241',
    glow1: 'rgba(99, 102, 241, 0.13)',
    glow2: 'rgba(59, 130, 246, 0.10)',
    glow3: 'rgba(139, 92, 246, 0.08)',
  },
  {
    id: 'sunset',
    nombre: 'Sunset',
    bg: '#0f0906',
    accentHex: '#f97316',
    accentRgb: '249, 115, 22',
    glow1: 'rgba(249, 115, 22, 0.13)',
    glow2: 'rgba(236, 72, 153, 0.08)',
    glow3: 'rgba(234, 179, 8, 0.08)',
  },
  {
    id: 'bosque',
    nombre: 'Bosque',
    bg: '#060d08',
    accentHex: '#10b981',
    accentRgb: '16, 185, 129',
    glow1: 'rgba(16, 185, 129, 0.12)',
    glow2: 'rgba(6, 182, 212, 0.07)',
    glow3: 'rgba(52, 211, 153, 0.07)',
  },
  {
    id: 'crimson',
    nombre: 'Carmesí',
    bg: '#0d0608',
    accentHex: '#ec4899',
    accentRgb: '236, 72, 153',
    glow1: 'rgba(236, 72, 153, 0.13)',
    glow2: 'rgba(168, 85, 247, 0.08)',
    glow3: 'rgba(239, 68, 68, 0.07)',
  },
];

// ─── Utilidades de tema ───────────────────────────────────────────────────────

export function aplicarTemaAlDOM(tema: Tema): void {
  const root = document.documentElement;
  root.style.setProperty('--bg', tema.bg);
  root.style.setProperty('--accent-hex', tema.accentHex);
  root.style.setProperty('--accent-rgb', tema.accentRgb);
  root.style.setProperty('--glow-1', tema.glow1);
  root.style.setProperty('--glow-2', tema.glow2);
  root.style.setProperty('--glow-3', tema.glow3);
}

export function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r}, ${g}, ${b}`;
}

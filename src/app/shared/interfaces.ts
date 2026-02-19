// ─── Interfaces compartidas entre asistencia y form-publico ──────────────────

export interface Tema {
  id: string;
  nombre: string;
  bg: string;
  accentHex: string;
  accentRgb: string;
  glow1: string;
  glow2: string;
  glow3: string;
}

export interface CampoFormulario {
  id: string;
  label: string;
  tipo: 'text' | 'email' | 'date' | 'number' | 'tel' | 'select';
  requerido: boolean;
  opciones?: string[];
}

export interface Equipo {
  id: string;
  nombre: string;
  color: string;
}

export interface ConfigFormulario {
  titulo: string;
  descripcion: string;
  logoUrl: string | null;
  campos: CampoFormulario[];
  tema: Tema;
  colorHabilitado: boolean;
  equipos: Equipo[];
}

export interface FormularioPublicado {
  id: string;
  titulo: string;
  descripcion?: string;
  campos: CampoFormulario[];
  tema: Tema;
  logo_url: string | null;
  color_habilitado: boolean;
  equipos: Equipo[];
  created_at: string;
}

export interface RespuestaFormulario {
  id: string;
  formulario_id: string;
  datos: Record<string, string>;
  color: string;
  equipo: string | null;
  created_at: string;
}

export interface FormularioLocal {
  id: string;
  titulo: string;
  guardadoEn: string; // ISO date string
}

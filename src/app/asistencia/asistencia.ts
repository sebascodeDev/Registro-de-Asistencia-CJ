import {
  Component,
  OnInit,
  OnDestroy,
  signal,
  afterNextRender,
  ElementRef,
  ViewChild,
  inject,
  Injector,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { Title } from '@angular/platform-browser';
import * as QRCode from 'qrcode';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { Tema, CampoFormulario, ConfigFormulario, RespuestaFormulario, FormularioLocal, Equipo } from '../shared/interfaces';
import { TEMAS, aplicarTemaAlDOM, hexToRgb } from '../shared/tema.utils';
import { SupabaseService } from '../services/supabase.service';

// ─── Interfaces locales ───────────────────────────────────────────────────────

interface CampoRegistrado {
  label: string;
  valor: string;
  tipo: string;
}

interface RegistroAsistencia {
  id: number;
  hora: string;
  color: string;
  campos: CampoRegistrado[];
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const LS_FORMULARIO_ID = 'ra:formulario-id';
const LS_FORMULARIOS   = 'ra:formularios';

// ─── Componente ───────────────────────────────────────────────────────────────

@Component({
  selector: 'app-asistencia',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, DatePipe, RouterLink],
  templateUrl: './asistencia.html',
  styleUrl: './asistencia.scss',
})
export class Asistencia implements OnInit, OnDestroy {
  // ─── Formulario dinámico ─────────────────────────────────────────────────
  formulario: FormGroup;
  formularioNuevoCampo: FormGroup;
  registros: RegistroAsistencia[] = [];
  colorAsignado: string = '';
  mostrarGestor: boolean = false;
  tabActiva: 'campos' | 'apariencia' | 'equipos' | 'tema' = 'campos';

  // ─── Apariencia ──────────────────────────────────────────────────────────
  tituloFormulario: string = 'Registro de Asistencia';
  descripcionFormulario: string = '';
  logoUrl: string | null = null;

  // ─── Equipos ─────────────────────────────────────────────────────────────
  equipos: Equipo[] = [];
  equiposActivos: boolean = true;
  nuevoEquipoNombre: string = '';
  nuevoEquipoColor: string = '#6366f1';

  // ─── Temas ───────────────────────────────────────────────────────────────
  readonly temas: Tema[] = TEMAS;
  temaActual: Tema = TEMAS[0];
  bgCustom: string = '';
  acentoCustom: string = '';

  // ─── Campos ──────────────────────────────────────────────────────────────
  campos: CampoFormulario[] = [
    { id: 'campo_nombre', label: 'Nombre completo', tipo: 'text', requerido: true },
    { id: 'campo_email', label: 'Correo electrónico', tipo: 'email', requerido: true },
    { id: 'campo_fecha', label: 'Fecha de asistencia', tipo: 'date', requerido: true },
  ];

  readonly tiposCampo = [
    { value: 'text', label: 'Texto' },
    { value: 'email', label: 'Email' },
    { value: 'date', label: 'Fecha' },
    { value: 'number', label: 'Número' },
    { value: 'tel', label: 'Teléfono' },
    { value: 'select', label: 'Selección' },
  ];

  // ─── Modo Creador ─────────────────────────────────────────────────────────
  readonly formularioId = signal<string | null>(null);
  readonly publicando = signal(false);
  readonly mostrarModalQR = signal(false);
  readonly publicarError = signal<string | null>(null);
  readonly enlacePublico = signal('');
  respuestasRemotely: RespuestaFormulario[] = [];
  private canal: RealtimeChannel | null = null;

  // ─── Vista respuestas ─────────────────────────────────────────────────────
  vistaModeRespuestas: 'tabla' | 'cards' = 'cards';
  filtroRespuestas: string = '';

  get respuestasFiltradasEditor(): RespuestaFormulario[] {
    const texto = this.filtroRespuestas.toLowerCase().trim();
    if (!texto) return this.respuestasRemotely;
    return this.respuestasRemotely.filter(r =>
      Object.values(r.datos).some((v: string) => v.toLowerCase().includes(texto)) ||
      (r.equipo ?? '').toLowerCase().includes(texto)
    );
  }

  @ViewChild('qrCanvas') qrCanvas!: ElementRef<HTMLCanvasElement>;

  private readonly supabase = inject(SupabaseService);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly titleService = inject(Title);

  constructor() {
    this.formulario = this.construirFormulario();
    this.formularioNuevoCampo = this.fb.group({
      label: ['', [Validators.required, Validators.minLength(2)]],
      tipo: ['text', Validators.required],
      requerido: [true],
      opciones: [''],
    });
    this.asignarColorAutomatico();
    this.aplicarTema(TEMAS[0]);
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  ngOnInit(): void {
    const editarId = this.route.snapshot.queryParamMap.get('editar');
    if (editarId) {
      void this.cargarParaEditar(editarId);
      return;
    }
    const id = localStorage.getItem(LS_FORMULARIO_ID);
    if (id) {
      this.formularioId.set(id);
      this.enlacePublico.set(`${window.location.origin}/f/${id}`);
      this.iniciarSuscripcion(id);
      void this.cargarRespuestas(id);
    }
    this.titleService.setTitle(this.tituloFormulario || 'Registro de Asistencia');
  }

  ngOnDestroy(): void {
    if (this.canal) {
      this.supabase.desuscribir(this.canal);
    }
  }

  // ─── Temas ────────────────────────────────────────────────────────────────

  aplicarTema(tema: Tema): void {
    this.temaActual = tema;
    this.bgCustom = '';
    this.acentoCustom = '';
    aplicarTemaAlDOM(tema);
  }

  onBgChange(event: Event): void {
    const hex = (event.target as HTMLInputElement).value;
    this.bgCustom = hex;
    document.documentElement.style.setProperty('--bg', hex);
  }

  onAcentoChange(event: Event): void {
    const hex = (event.target as HTMLInputElement).value;
    this.acentoCustom = hex;
    const rgb = hexToRgb(hex);
    document.documentElement.style.setProperty('--accent-hex', hex);
    document.documentElement.style.setProperty('--accent-rgb', rgb);
  }

  // ─── Formulario dinámico ──────────────────────────────────────────────────

  get tipoNuevoCampo(): string {
    return this.formularioNuevoCampo.get('tipo')?.value as string;
  }

  construirFormulario(): FormGroup {
    const controls: Record<string, unknown> = {};
    for (const campo of this.campos) {
      controls[campo.id] = ['', campo.requerido ? Validators.required : []];
    }
    return this.fb.group(controls);
  }

  reconstruirFormulario(): void {
    const valores = this.formulario.value as Record<string, unknown>;
    this.formulario = this.construirFormulario();
    for (const campo of this.campos) {
      if (valores[campo.id] !== undefined) {
        this.formulario.get(campo.id)?.setValue(valores[campo.id]);
      }
    }
  }

  agregarCampo(): void {
    if (this.formularioNuevoCampo.invalid) return;
    const { label, tipo, requerido, opciones } = this.formularioNuevoCampo.value as {
      label: string;
      tipo: CampoFormulario['tipo'];
      requerido: boolean;
      opciones: string;
    };

    const nuevoCampo: CampoFormulario = {
      id: 'campo_' + Date.now(),
      label: label.trim(),
      tipo,
      requerido,
    };

    if (tipo === 'select' && opciones) {
      nuevoCampo.opciones = opciones
        .split(',')
        .map((o) => o.trim())
        .filter((o) => o.length > 0);
    }

    this.campos = [...this.campos, nuevoCampo];
    this.reconstruirFormulario();
    this.formularioNuevoCampo.reset({ label: '', tipo: 'text', requerido: true, opciones: '' });
  }

  eliminarCampo(id: string): void {
    this.campos = this.campos.filter((c) => c.id !== id);
    this.reconstruirFormulario();
  }

  // ─── Equipos ──────────────────────────────────────────────────────────────

  agregarEquipo(nombre: string, color: string): void {
    if (!nombre.trim()) return;
    this.equipos = [...this.equipos, {
      id: 'equipo_' + Date.now(),
      nombre: nombre.trim(),
      color,
    }];
    this.nuevoEquipoNombre = '';
  }

  eliminarEquipo(id: string): void {
    this.equipos = this.equipos.filter(e => e.id !== id);
  }

  // ─── Color y registros ────────────────────────────────────────────────────

  asignarColorAutomatico(): void {
    if (this.equipos.length > 0) {
      const idx = Math.floor(Math.random() * this.equipos.length);
      this.colorAsignado = this.equipos[idx].color;
    } else {
      this.colorAsignado = '#6366f1';
    }
  }

  onSubmit(): void {
    if (this.formulario.valid) {
      const camposRegistrados: CampoRegistrado[] = this.campos.map((campo) => ({
        label: campo.label,
        valor: (this.formulario.value as Record<string, string>)[campo.id] ?? '',
        tipo: campo.tipo,
      }));

      this.registros.unshift({
        id: Date.now(),
        hora: new Date().toLocaleTimeString(),
        color: this.colorAsignado,
        campos: camposRegistrados,
      });

      this.formulario.reset();
      this.asignarColorAutomatico();
    }
  }

  eliminarRegistro(id: number): void {
    this.registros = this.registros.filter((reg) => reg.id !== id);
  }

  // ─── Logo ─────────────────────────────────────────────────────────────────

  onLogoUpload(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.logoUrl = reader.result as string;
    };
    reader.readAsDataURL(file);
    input.value = '';
  }

  eliminarLogo(): void {
    this.logoUrl = null;
  }

  onTituloInput(event: Event): void {
    const valor = (event.target as HTMLInputElement).value;
    this.tituloFormulario = valor;
    this.titleService.setTitle(valor || 'Registro de Asistencia');
  }

  // ─── Modo Creador: publicar ───────────────────────────────────────────────

  async publicarFormulario(): Promise<void> {
    if (this.campos.length === 0) return;

    this.publicando.set(true);
    this.publicarError.set(null);

    const config: ConfigFormulario = {
      titulo: this.tituloFormulario,
      descripcion: this.descripcionFormulario,
      logoUrl: this.logoUrl,
      campos: this.campos,
      tema: this.temaActual,
      colorHabilitado: this.equiposActivos && this.equipos.length > 0,
      equipos: this.equipos,
    };

    try {
      const existingId = this.formularioId();
      let id: string;

      if (existingId) {
        await this.supabase.actualizarFormulario(existingId, config);
        id = existingId;
        this.actualizarTituloEnLista(id, this.tituloFormulario);
      } else {
        id = await this.supabase.publicarFormulario(config);
        localStorage.setItem(LS_FORMULARIO_ID, id);
        this.formularioId.set(id);
        this.guardarEnLista(id, this.tituloFormulario);
        this.iniciarSuscripcion(id);
        void this.cargarRespuestas(id);
      }

      const enlace = `${window.location.origin}/f/${id}`;
      this.enlacePublico.set(enlace);
      this.mostrarModalQR.set(true);

      afterNextRender(
        () => {
          if (this.qrCanvas?.nativeElement) {
            void QRCode.toCanvas(this.qrCanvas.nativeElement, enlace, {
              width: 220,
              margin: 2,
              color: { dark: '#ffffff', light: '#00000000' },
            });
          }
        },
        { injector: this.injector }
      );
    } catch {
      this.publicarError.set('No se pudo publicar el formulario. Verifica tu conexión con Supabase.');
    } finally {
      this.publicando.set(false);
    }
  }

  abrirModalQR(): void {
    this.mostrarModalQR.set(true);
    afterNextRender(
      () => {
        if (this.qrCanvas?.nativeElement) {
          void QRCode.toCanvas(this.qrCanvas.nativeElement, this.enlacePublico(), {
            width: 220,
            margin: 2,
            color: { dark: '#ffffff', light: '#00000000' },
          });
        }
      },
      { injector: this.injector }
    );
  }

  async copiarEnlace(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.enlacePublico());
    } catch {
      // Fallback: select text
    }
  }

  // ─── Realtime ─────────────────────────────────────────────────────────────

  private iniciarSuscripcion(id: string): void {
    if (this.canal) {
      this.supabase.desuscribir(this.canal);
    }
    this.canal = this.supabase.suscribirRespuestas(id, (respuesta) => {
      this.respuestasRemotely = [respuesta, ...this.respuestasRemotely];
    });
  }

  private async cargarRespuestas(id: string): Promise<void> {
    try {
      this.respuestasRemotely = await this.supabase.obtenerRespuestas(id);
    } catch {
      // No bloquea la UI — el realtime poblará nuevas respuestas de todas formas
    }
  }

  // ─── Dashboard helpers ────────────────────────────────────────────────────

  private async cargarParaEditar(id: string): Promise<void> {
    try {
      const f = await this.supabase.obtenerFormulario(id);
      this.tituloFormulario = f.titulo;
      this.titleService.setTitle(f.titulo);
      this.descripcionFormulario = f.descripcion ?? '';
      this.logoUrl = f.logo_url;
      this.campos = f.campos;
      this.equipos = f.equipos ?? [];
      this.equiposActivos = f.color_habilitado ?? true;
      this.aplicarTema(f.tema);
      this.reconstruirFormulario();
      this.formularioId.set(id);
      this.enlacePublico.set(`${window.location.origin}/f/${id}`);
      localStorage.setItem(LS_FORMULARIO_ID, id);
      this.iniciarSuscripcion(id);
      void this.cargarRespuestas(id);
    } catch {
      // Si falla, continúa con el estado vacío
    }
  }

  private guardarEnLista(id: string, titulo: string): void {
    const lista = this.leerLista();
    if (!lista.find(f => f.id === id)) {
      lista.unshift({ id, titulo, guardadoEn: new Date().toISOString() });
      localStorage.setItem(LS_FORMULARIOS, JSON.stringify(lista));
    }
  }

  private actualizarTituloEnLista(id: string, titulo: string): void {
    const lista = this.leerLista();
    const item = lista.find(f => f.id === id);
    if (item) {
      item.titulo = titulo;
      localStorage.setItem(LS_FORMULARIOS, JSON.stringify(lista));
    }
  }

  private leerLista(): FormularioLocal[] {
    try {
      return JSON.parse(localStorage.getItem(LS_FORMULARIOS) ?? '[]') as FormularioLocal[];
    } catch {
      return [];
    }
  }

  irAlDashboard(): void {
    void this.router.navigate(['/dashboard']);
  }
}

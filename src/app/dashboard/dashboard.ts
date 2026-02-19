import {
  Component,
  OnInit,
  signal,
  computed,
  inject,
  Injector,
  ViewChild,
  ElementRef,
  afterNextRender,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import * as QRCode from 'qrcode';

import { SupabaseService } from '../services/supabase.service';
import { FormularioLocal, RespuestaFormulario, CampoFormulario } from '../shared/interfaces';
import { TEMAS, aplicarTemaAlDOM } from '../shared/tema.utils';

const LS_FORMULARIOS   = 'ra:formularios';
const LS_FORMULARIO_ID = 'ra:formulario-id';

interface FormularioEnDashboard extends FormularioLocal {
  cargandoConteo: boolean;
  conteoRespuestas: number;
  cargandoRespuestas: boolean;
  respuestas: RespuestaFormulario[];
  campos: CampoFormulario[];
  eliminando: boolean;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, DatePipe],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly titleService = inject(Title);

  formularios: FormularioEnDashboard[] = [];
  readonly cargandoInicial = signal(true);

  // ─── Sidebar y selección ──────────────────────────────────────────────────
  readonly formularioSeleccionado = signal<FormularioEnDashboard | null>(null);
  readonly sidebarAbierto = signal(false);

  // ─── Filtros ──────────────────────────────────────────────────────────────
  readonly filtroTexto = signal('');
  readonly filtroEquipo = signal('');
  readonly filtroFecha = signal<'todo' | 'hoy' | 'semana'>('todo');
  readonly filtroOrden = signal<'desc' | 'asc'>('desc');
  readonly vistaMode = signal<'tabla' | 'cards'>('tabla');
  readonly refrescando = signal(false);

  readonly equiposDisponibles = computed<string[]>(() => {
    const f = this.formularioSeleccionado();
    if (!f) return [];
    const nombres = f.respuestas
      .map(r => r.equipo)
      .filter((e): e is string => !!e);
    return [...new Set(nombres)].sort();
  });

  readonly respuestasFiltradas = computed<RespuestaFormulario[]>(() => {
    const f = this.formularioSeleccionado();
    if (!f) return [];
    let lista = [...f.respuestas];

    const texto = this.filtroTexto().toLowerCase().trim();
    if (texto) {
      lista = lista.filter(r =>
        Object.values(r.datos).some(v => v.toLowerCase().includes(texto)) ||
        (r.equipo ?? '').toLowerCase().includes(texto)
      );
    }

    const equipo = this.filtroEquipo();
    if (equipo) lista = lista.filter(r => r.equipo === equipo);

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const fecha = this.filtroFecha();
    if (fecha === 'hoy') {
      lista = lista.filter(r => new Date(r.created_at) >= hoy);
    } else if (fecha === 'semana') {
      const semana = new Date(hoy);
      semana.setDate(hoy.getDate() - 7);
      lista = lista.filter(r => new Date(r.created_at) >= semana);
    }

    if (this.filtroOrden() === 'asc') lista.reverse();
    return lista;
  });

  // ─── Modal QR ─────────────────────────────────────────────────────────────
  modalQRFormulario: FormularioEnDashboard | null = null;
  readonly mostrarModalQR = signal(false);
  @ViewChild('qrCanvas') qrCanvas!: ElementRef<HTMLCanvasElement>;

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  ngOnInit(): void {
    aplicarTemaAlDOM(TEMAS[0]);
    this.titleService.setTitle('Mis formularios — Registro');

    this.formularios = this.leerLista().map(f => ({
      ...f,
      cargandoConteo: true,
      conteoRespuestas: 0,
      cargandoRespuestas: false,
      respuestas: [],
      campos: [],
      eliminando: false,
    }));

    this.cargandoInicial.set(false);
    this.cargarConteos();
  }

  // ─── Selección y filtros ──────────────────────────────────────────────────

  async seleccionarFormulario(f: FormularioEnDashboard): Promise<void> {
    this.formularioSeleccionado.set(f);
    this.sidebarAbierto.set(false);
    this.limpiarFiltros();
    this.titleService.setTitle(f.titulo);
    if (!f.respuestas.length && !f.cargandoRespuestas) {
      f.cargandoRespuestas = true;
      try {
        const config = await this.supabase.obtenerFormulario(f.id);
        f.campos = config.campos;
        f.respuestas = await this.supabase.obtenerRespuestas(f.id);
        f.conteoRespuestas = f.respuestas.length;
      } catch { /* silent */ }
      finally {
        f.cargandoRespuestas = false;
        this.reflejarCambios(f);
      }
    }
  }

  limpiarFiltros(): void {
    this.filtroTexto.set('');
    this.filtroEquipo.set('');
    this.filtroFecha.set('todo');
    this.filtroOrden.set('desc');
  }

  exportarCSV(): void {
    const f = this.formularioSeleccionado();
    if (!f) return;
    const headers = ['Equipo', ...f.campos.map(c => c.label), 'Hora'];
    const rows = this.respuestasFiltradas().map(r => [
      r.equipo ?? r.color,
      ...f.campos.map(c => r.datos[c.id] ?? ''),
      new Date(r.created_at).toLocaleString(),
    ]);
    const csv = [headers, ...rows]
      .map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${f.titulo}-respuestas.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ─── Refrescar ────────────────────────────────────────────────────────────

  async refrescarRespuestas(): Promise<void> {
    const f = this.formularioSeleccionado();
    if (!f || this.refrescando()) return;
    this.refrescando.set(true);
    try {
      const config = await this.supabase.obtenerFormulario(f.id);
      f.campos = config.campos;
      f.respuestas = await this.supabase.obtenerRespuestas(f.id);
      f.conteoRespuestas = f.respuestas.length;
    } catch { /* silent */ }
    finally {
      this.refrescando.set(false);
      this.reflejarCambios(f);
    }
  }

  // Crea una nueva referencia del formulario para disparar la reactividad de signals
  private reflejarCambios(f: FormularioEnDashboard): void {
    const updated = { ...f };
    const idx = this.formularios.findIndex(x => x.id === f.id);
    if (idx !== -1) this.formularios[idx] = updated;
    if (this.formularioSeleccionado()?.id === f.id) {
      this.formularioSeleccionado.set(updated);
    }
  }

  // ─── Conteos ──────────────────────────────────────────────────────────────

  private cargarConteos(): void {
    for (const f of this.formularios) {
      void this.supabase.obtenerRespuestas(f.id).then(respuestas => {
        f.conteoRespuestas = respuestas.length;
        f.cargandoConteo = false;
      }).catch(() => {
        f.cargandoConteo = false;
      });
    }
  }

  // ─── QR ───────────────────────────────────────────────────────────────────

  abrirQR(f: FormularioEnDashboard): void {
    this.modalQRFormulario = f;
    this.mostrarModalQR.set(true);
    const enlace = this.enlaceDe(f);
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
  }

  cerrarQR(): void {
    this.mostrarModalQR.set(false);
    this.modalQRFormulario = null;
  }

  // ─── Acciones ─────────────────────────────────────────────────────────────

  enlaceDe(f: FormularioEnDashboard): string {
    return `${window.location.origin}/f/${f.id}`;
  }

  copiarEnlace(f: FormularioEnDashboard): void {
    void navigator.clipboard.writeText(this.enlaceDe(f));
  }

  editarFormulario(f: FormularioEnDashboard): void {
    void this.router.navigate(['/editor'], { queryParams: { editar: f.id } });
  }

  async eliminarFormulario(f: FormularioEnDashboard): Promise<void> {
    if (!confirm(`¿Eliminar "${f.titulo}"? Se borrarán todas sus respuestas.`)) return;

    f.eliminando = true;
    try {
      await this.supabase.eliminarFormulario(f.id);
      this.formularios = this.formularios.filter(x => x.id !== f.id);
      if (this.formularioSeleccionado()?.id === f.id) {
        this.formularioSeleccionado.set(null);
      }
      this.quitarDeLista(f.id);
    } catch {
      f.eliminando = false;
    }
  }

  nuevoFormulario(): void {
    localStorage.removeItem(LS_FORMULARIO_ID);
    void this.router.navigate(['/editor']);
  }

  irAlEditor(): void {
    void this.router.navigate(['/editor']);
  }

  // ─── localStorage ─────────────────────────────────────────────────────────

  private leerLista(): FormularioLocal[] {
    try {
      return JSON.parse(localStorage.getItem(LS_FORMULARIOS) ?? '[]') as FormularioLocal[];
    } catch {
      return [];
    }
  }

  private quitarDeLista(id: string): void {
    const lista = this.leerLista().filter(f => f.id !== id);
    localStorage.setItem(LS_FORMULARIOS, JSON.stringify(lista));
    if (localStorage.getItem(LS_FORMULARIO_ID) === id) {
      localStorage.removeItem(LS_FORMULARIO_ID);
    }
  }
}

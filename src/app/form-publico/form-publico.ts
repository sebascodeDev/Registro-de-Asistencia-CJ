import {
  Component,
  OnInit,
  signal,
  inject,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Title } from '@angular/platform-browser';

import { SupabaseService } from '../services/supabase.service';
import { aplicarTemaAlDOM } from '../shared/tema.utils';
import { FormularioPublicado, CampoFormulario, Equipo } from '../shared/interfaces';

@Component({
  selector: 'app-form-publico',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './form-publico.html',
  styleUrl: './form-publico.scss',
})
export class FormPublico implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly supabase = inject(SupabaseService);
  private readonly fb = inject(FormBuilder);
  private readonly titleService = inject(Title);

  // ─── State signals ────────────────────────────────────────────────────────
  readonly cargando = signal(true);
  readonly enviando = signal(false);
  readonly enviado = signal(false);
  readonly errorMsg = signal<string | null>(null);
  readonly config = signal<FormularioPublicado | null>(null);

  readonly campos = computed<CampoFormulario[]>(() => this.config()?.campos ?? []);

  // ─── Reactive form ────────────────────────────────────────────────────────
  formulario!: FormGroup;
  equipoAsignado: Equipo | null = null;

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.errorMsg.set('Enlace inválido: falta el identificador del formulario.');
      this.cargando.set(false);
      return;
    }
    void this.cargarFormulario(id);
  }

  // ─── Data loading ─────────────────────────────────────────────────────────

  private async cargarFormulario(id: string): Promise<void> {
    try {
      const formulario = await this.supabase.obtenerFormulario(id);
      this.config.set(formulario);
      this.titleService.setTitle(formulario.titulo);
      aplicarTemaAlDOM(formulario.tema);
      this.construirFormulario(formulario.campos);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      if (msg === 'FORMULARIO_NO_ENCONTRADO') {
        this.errorMsg.set('Este formulario no existe o fue eliminado.');
      } else {
        this.errorMsg.set('No se pudo cargar el formulario. Verifica tu conexión.');
      }
    } finally {
      this.cargando.set(false);
    }
  }

  private construirFormulario(campos: CampoFormulario[]): void {
    const controls: Record<string, unknown> = {};
    for (const campo of campos) {
      controls[campo.id] = ['', campo.requerido ? Validators.required : []];
    }
    this.formulario = this.fb.group(controls);
  }

  // ─── Submit ────────────────────────────────────────────────────────────────

  async onSubmit(): Promise<void> {
    if (this.formulario.invalid || this.enviando()) return;

    const formularioConfig = this.config();
    if (!formularioConfig) return;

    this.enviando.set(true);
    this.errorMsg.set(null);

    try {
      const datos: Record<string, string> = {};
      for (const campo of formularioConfig.campos) {
        datos[campo.id] = String(
          (this.formulario.value as Record<string, unknown>)[campo.id] ?? ''
        );
      }

      const equipos = formularioConfig.equipos ?? [];
      let equipo: Equipo | null = null;
      if (equipos.length > 0) {
        const conteos = await this.supabase.obtenerConteosEquipos(formularioConfig.id);
        equipo = equipos.reduce((min, eq) =>
          (conteos[eq.nombre] ?? 0) < (conteos[min.nombre] ?? 0) ? eq : min
        );
      }

      await this.supabase.guardarRespuesta(
        formularioConfig.id,
        datos,
        equipo?.color ?? '#6b7280',
        equipo?.nombre ?? null
      );

      this.equipoAsignado = equipo;
      this.enviado.set(true);
      this.formulario.reset();
    } catch {
      this.errorMsg.set('No se pudo enviar el formulario. Inténtalo de nuevo.');
    } finally {
      this.enviando.set(false);
    }
  }

  enviarOtroRegistro(): void {
    this.equipoAsignado = null;
    this.enviado.set(false);
  }
}

import { Injectable, NgZone } from '@angular/core';
import { createClient, SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { ConfigFormulario, FormularioPublicado, RespuestaFormulario } from '../shared/interfaces';

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly client: SupabaseClient;

  constructor(private readonly ngZone: NgZone) {
    this.client = createClient(environment.supabaseUrl, environment.supabaseAnonKey);
  }

  // ─── Formularios ──────────────────────────────────────────────────────────

  async publicarFormulario(config: ConfigFormulario): Promise<string> {
    const { data, error } = await this.client
      .from('formularios')
      .insert({
        titulo: config.titulo,
        descripcion: config.descripcion,
        campos: config.campos,
        tema: config.tema,
        logo_url: config.logoUrl,
        color_habilitado: config.colorHabilitado,
        equipos: config.equipos,
      })
      .select('id')
      .single();

    if (error) throw new Error(error.message);
    return (data as Record<string, unknown>)['id'] as string;
  }

  async actualizarFormulario(id: string, config: ConfigFormulario): Promise<void> {
    const { error } = await this.client
      .from('formularios')
      .update({
        titulo: config.titulo,
        descripcion: config.descripcion,
        campos: config.campos,
        tema: config.tema,
        logo_url: config.logoUrl,
        color_habilitado: config.colorHabilitado,
        equipos: config.equipos,
      })
      .eq('id', id);

    if (error) throw new Error(error.message);
  }

  async eliminarFormulario(id: string): Promise<void> {
    const { error } = await this.client
      .from('formularios')
      .delete()
      .eq('id', id);

    if (error) throw new Error(error.message);
  }

  async obtenerFormulario(id: string): Promise<FormularioPublicado> {
    const { data, error } = await this.client
      .from('formularios')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        throw new Error('FORMULARIO_NO_ENCONTRADO');
      }
      throw new Error(error.message);
    }
    return data as FormularioPublicado;
  }

  // ─── Respuestas ───────────────────────────────────────────────────────────

  async guardarRespuesta(
    formularioId: string,
    datos: Record<string, string>,
    color: string,
    equipo: string | null
  ): Promise<void> {
    const { error } = await this.client
      .from('respuestas')
      .insert({ formulario_id: formularioId, datos, color, equipo });

    if (error) throw new Error(error.message);
  }

  async obtenerRespuestas(formularioId: string): Promise<RespuestaFormulario[]> {
    const { data, error } = await this.client
      .from('respuestas')
      .select('*')
      .eq('formulario_id', formularioId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return (data ?? []) as RespuestaFormulario[];
  }

  async obtenerConteosEquipos(formularioId: string): Promise<Record<string, number>> {
    const { data, error } = await this.client
      .from('respuestas')
      .select('equipo')
      .eq('formulario_id', formularioId);

    if (error || !data) return {};
    const conteos: Record<string, number> = {};
    for (const r of data) {
      const eq = (r as Record<string, unknown>)['equipo'] as string | null;
      if (eq) conteos[eq] = (conteos[eq] ?? 0) + 1;
    }
    return conteos;
  }

  // ─── Realtime ─────────────────────────────────────────────────────────────

  suscribirRespuestas(
    formularioId: string,
    onNuevaRespuesta: (respuesta: RespuestaFormulario) => void
  ): RealtimeChannel {
    return this.client
      .channel(`respuestas_${formularioId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'respuestas',
          filter: `formulario_id=eq.${formularioId}`,
        },
        (payload) => {
          this.ngZone.run(() => {
            onNuevaRespuesta(payload.new as RespuestaFormulario);
          });
        }
      )
      .subscribe();
  }

  desuscribir(channel: RealtimeChannel): void {
    void this.client.removeChannel(channel);
  }
}

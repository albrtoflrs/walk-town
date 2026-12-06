import { createClient, SupabaseClient, Session } from '@supabase/supabase-js';
import { SaveData, GoblinData, Resources } from '../game/types';

/**
 * Multijugador asíncrono con Supabase.
 * La clave publicable es pública por diseño: la seguridad está en las políticas RLS
 * y en las funciones del servidor (las visitas solo se crean y cobran vía RPC).
 */
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? 'https://esyypsrqwdqcqvfsemjd.supabase.co';
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) ?? 'sb_publishable__JsvthDHfhkpt0_ZgWwkSQ_hBIht16K';

export interface CloudNeighbor {
  id: string;
  name: string;
  biome: string;
  place: string;
  salon_level: number;
  population: number;
  has_market: boolean;
  ruler: string;
}

export interface CloudVisitor {
  id: string;
  goblin: Partial<GoblinData>;
  guest_note: string | null;
  from_name: string;
  from_ruler: string;
  cargo: Partial<Resources>;
  outcome: string | null;
  arrives_at: string;
}

export interface VisitResult {
  status: 'travelling' | 'collected';
  arrives_at?: string;
  outcome?: 'sold' | 'returned';
  payment?: number;
  cargo?: Partial<Resources>;
  burgo?: string;
  biome?: string;
  ruler?: string;
}

export interface CloudBurgo {
  id: string;
  save: SaveData | null;
  is_public: boolean;
  updated_at: string;
}

type Listener = (s: Session | null) => void;

/** «de» + nombre, contrayendo «de el» en «del» (las firmas suelen empezar por «el …»). */
export const de = (who: string) => (/^el\s/i.test(who) ? 'del ' + who.slice(3) : 'de ' + who);

/** Traduce los errores del servidor a frases del juego. */
export function cloudError(e: unknown): string {
  const m = String((e as any)?.message ?? e);
  if (m.includes('too_many')) return 'Ya tienes cuatro duendes de viaje. Espera a que vuelva alguno.';
  if (m.includes('too_heavy')) return 'Esa carga pesa demasiado: como mucho 80 en total.';
  if (m.includes('bad_target')) return 'Ese burgo ya no recibe visitas.';
  if (m.includes('no_burgo')) return 'Tu burgo aún no está en la nube. Inténtalo en unos segundos.';
  if (m.includes('rate limit') || m.includes('security purposes')) return 'Demasiados intentos. Espera un minuto y prueba otra vez.';
  if (m.includes('Token has expired') || m.includes('invalid')) return 'Ese código no sirve o ha caducado. Pide uno nuevo.';
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'Sin conexión con los caminos del reino. Revisa tu internet.';
  return 'Algo falló en el camino: ' + m;
}

class Cloud {
  readonly client: SupabaseClient | null;
  session: Session | null = null;
  burgoId: string | null = null;
  displayName = '';
  isPublic = true;
  private listeners: Listener[] = [];
  private ready: Promise<void>;
  private saveTimer = 0;
  private pending: SaveData | null = null;
  private pushing = false;
  /** Las subidas esperan hasta saber si la cuenta ya tenía otro burgo. */
  paused = true;
  /** Burgo distinto guardado en la cuenta, pendiente de que el jugador elija. */
  conflict: SaveData | null = null;

  constructor() {
    this.client = URL && KEY ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } }) : null;
    this.ready = this.client
      ? this.client.auth.getSession().then(({ data }) => this.setSession(data.session)).catch(() => undefined)
      : Promise.resolve();
    // No se puede esperar a otras llamadas de Supabase dentro de este callback: se difiere.
    this.client?.auth.onAuthStateChange((_evt, s) => { setTimeout(() => void this.setSession(s), 0); });
  }

  get enabled() { return !!this.client; }
  get user() { return this.session?.user ?? null; }
  get signedIn() { return !!this.session; }

  whenReady() { return this.ready; }

  onChange(fn: Listener) {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter((l) => l !== fn); };
  }

  private sid: string | null | undefined = undefined;

  private async setSession(s: Session | null) {
    const id = s?.user.id ?? null;
    if (id === this.sid) { this.session = s; return; } // mismo usuario (p. ej. token renovado)
    this.sid = id;
    this.session = s;
    this.burgoId = null;
    this.paused = true;
    this.conflict = null;
    if (s) await this.loadProfile().catch(() => undefined);
    // Limpia el #access_token del enlace mágico de la barra de direcciones
    if (location.hash.includes('access_token') || location.hash.includes('error_description')) history.replaceState(null, '', location.pathname + location.search);
    for (const l of this.listeners) l(s);
  }

  // ------------------------------------------------------------- cuenta
  async sendLink(email: string) {
    if (!this.client) throw new Error('offline');
    const { error } = await this.client.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true },
    });
    if (error) throw error;
  }

  async verifyCode(email: string, token: string) {
    if (!this.client) throw new Error('offline');
    const { data, error } = await this.client.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'email' });
    if (error) throw error;
    await this.setSession(data.session);
  }

  async signOut() {
    await this.client?.auth.signOut();
    await this.setSession(null);
  }

  private async loadProfile() {
    const c = this.client!;
    const uid = this.user!.id;
    const [{ data: p }, { data: b }] = await Promise.all([
      c.from('profiles').select('display_name').eq('id', uid).maybeSingle(),
      c.from('burgos').select('id,is_public').eq('owner', uid).maybeSingle(),
    ]);
    this.displayName = p?.display_name ?? '';
    this.burgoId = b?.id ?? null;
    this.isPublic = b?.is_public ?? true;
  }

  async setDisplayName(name: string) {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!clean || !this.client || !this.user) return;
    const { error } = await this.client.from('profiles').upsert({ id: this.user.id, display_name: clean });
    if (error) throw error;
    this.displayName = clean;
  }

  async setPublic(on: boolean) {
    this.isPublic = on;
    if (!this.client || !this.user || !this.burgoId) return;
    const { error } = await this.client.from('burgos').update({ is_public: on }).eq('id', this.burgoId);
    if (error) throw error;
  }

  // ------------------------------------------------------------- burgo
  async fetchMine(): Promise<CloudBurgo | null> {
    if (!this.client || !this.user) return null;
    const { data, error } = await this.client.from('burgos').select('id,save,is_public,updated_at').eq('owner', this.user.id).maybeSingle();
    if (error) throw error;
    if (data) { this.burgoId = data.id; this.isPublic = data.is_public; }
    return data as CloudBurgo | null;
  }

  /** Programa una subida del guardado (como mucho una cada 20 s). */
  queueSave(s: SaveData, soon = false) {
    if (!this.signedIn) return;
    this.pending = s;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flush(), soon ? 300 : 20000);
  }

  async flush() {
    const s = this.pending;
    if (!s || !this.client || !this.user || this.pushing || this.paused) return;
    this.pending = null;
    this.pushing = true;
    try {
      const row = {
        owner: this.user.id,
        name: s.cityName.slice(0, 40),
        biome: s.biomeId,
        place: s.mode,
        salon_level: s.buildings.find((b) => b.type === 'salon')?.level ?? 1,
        population: s.goblins.length,
        has_market: s.buildings.some((b) => b.type === 'mercado' && b.condition > 0.15),
        save: s,
        is_public: this.isPublic,
      };
      const { data, error } = await this.client.from('burgos').upsert(row, { onConflict: 'owner' }).select('id').single();
      if (error) throw error;
      this.burgoId = data.id;
    } catch (e) {
      console.warn('No se pudo subir el burgo', e);
      if (!this.pending) this.pending = s;
    } finally {
      this.pushing = false;
    }
  }

  /** Subida inmediata (al salir o al cerrar la página; mejor esfuerzo). */
  flushNow(s: SaveData) {
    if (!this.signedIn) return;
    this.pending = s;
    clearTimeout(this.saveTimer);
    void this.flush();
  }

  /**
   * Decide qué burgo usar al entrar con una cuenta:
   * - la cuenta no tiene burgo → se sube el local;
   * - no hay burgo local → se usa el de la nube;
   * - es el mismo burgo → gana la copia más reciente;
   * - son burgos distintos → `conflict` y el jugador elige (las subidas siguen en pausa).
   */
  async reconcile(local: SaveData | null): Promise<SaveData | null> {
    if (!this.signedIn) return local;
    const mine = await this.fetchMine();
    const remote = mine?.save && mine.save.version === 1 && Array.isArray(mine.save.buildings) ? mine.save : null;
    let use = local;
    if (!remote) use = local;
    else if (!local) use = remote;
    else if (remote.createdAt === local.createdAt) use = (remote.lastSeen ?? 0) > (local.lastSeen ?? 0) ? remote : local;
    else { this.conflict = remote; return local; }
    this.conflict = null;
    this.paused = false;
    if (use) this.queueSave(use, true);
    return use;
  }

  /** El jugador resolvió el conflicto quedándose con el burgo local. */
  keepLocal(s: SaveData) {
    this.conflict = null;
    this.paused = false;
    this.queueSave(s, true);
  }

  // ----------------------------------------------------------- vecinos
  async neighbors(limit = 12): Promise<CloudNeighbor[]> {
    if (!this.client || !this.signedIn) return [];
    const { data, error } = await this.client.rpc('list_neighbors', { p_limit: limit });
    if (error) throw error;
    return (data ?? []) as CloudNeighbor[];
  }

  async sendVisit(to: string, goblin: GoblinData, cargo: Partial<Resources>, note: string, seconds: number) {
    if (!this.client) throw new Error('offline');
    const look = { name: goblin.name, styleId: goblin.styleId, species: goblin.species, skin: goblin.skin, outfit: goblin.outfit, colors: goblin.colors, scale: goblin.scale, personality: goblin.personality };
    const { data, error } = await this.client.rpc('send_visit', { p_to: to, p_goblin: look, p_cargo: cargo, p_note: note || null, p_seconds: seconds });
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as { id: string; arrives_at: string };
    return { id: row.id, arrivesAt: Date.parse(row.arrives_at) };
  }

  async collectVisit(id: string): Promise<VisitResult> {
    if (!this.client) throw new Error('offline');
    const { data, error } = await this.client.rpc('collect_visit', { p_id: id });
    if (error) throw error;
    return data as VisitResult;
  }

  async claimFees(): Promise<{ oro: number; visits: number }> {
    if (!this.client || !this.burgoId) return { oro: 0, visits: 0 };
    const { data, error } = await this.client.rpc('claim_market_fees');
    if (error) throw error;
    return data as { oro: number; visits: number };
  }

  async recentVisitors(hours = 24): Promise<CloudVisitor[]> {
    if (!this.client || !this.burgoId) return [];
    const { data, error } = await this.client.rpc('recent_visitors', { p_hours: hours });
    if (error) throw error;
    return (data ?? []) as CloudVisitor[];
  }
}

export const cloud = new Cloud();

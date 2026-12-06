import * as THREE from 'three';

/**
 * Niveles de calidad gráfica. Se detectan por la GPU del dispositivo y el jugador
 * puede cambiarlos en «Burgo › Gráficos» (se aplica al recargar).
 */
export type QualityLevel = 'alto' | 'medio' | 'bajo';

export interface QualitySettings {
  level: QualityLevel;
  /** Texturas de 1024 px (si no, 512 px). */
  hdTextures: boolean;
  shadowMap: number;
  /** Suavizado de las sombras (radio del filtro PCF). */
  shadowRadius: number;
  maxPixelRatio: number;
  /** Postprocesado (solo en maqueta; en AR la cámara compone la imagen). */
  ao: boolean;
  bloom: boolean;
  smaa: boolean;
  tiltShift: boolean;
  /** Densidad de hierba y del bosque lejano (0..1). */
  detail: number;
}

const PRESETS: Record<QualityLevel, Omit<QualitySettings, 'level'>> = {
  alto: { hdTextures: true, shadowMap: 2048, shadowRadius: 3, maxPixelRatio: 2, ao: true, bloom: true, smaa: true, tiltShift: true, detail: 1 },
  medio: { hdTextures: false, shadowMap: 1024, shadowRadius: 2, maxPixelRatio: 1.6, ao: false, bloom: true, smaa: true, tiltShift: false, detail: 0.6 },
  bajo: { hdTextures: false, shadowMap: 1024, shadowRadius: 1, maxPixelRatio: 1.25, ao: false, bloom: false, smaa: false, tiltShift: false, detail: 0.35 },
};

export const QUALITY_NAMES: Record<QualityLevel, string> = { alto: 'Alta', medio: 'Media', bajo: 'Baja' };
const KEY = 'walktown.quality';

function gpuName(): string {
  try {
    const cv = document.createElement('canvas');
    const gl = (cv.getContext('webgl2') ?? cv.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

/** Nivel sugerido para este dispositivo. */
export function detectLevel(): QualityLevel {
  const ua = navigator.userAgent;
  const gpu = gpuName();
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const apple = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const mobile = apple || /Android|Mobile/i.test(ua);
  if (/SwiftShader|llvmpipe|Software/i.test(gpu)) return 'bajo';
  if (!mobile) return /Intel.*(HD|UHD) Graphics/i.test(gpu) ? 'medio' : 'alto';
  if (apple) return 'alto';
  if (mem <= 3) return 'bajo';
  if (/Adreno \(TM\) (6[4-9]\d|[78]\d\d)|Adreno.*(73\d|74\d|75\d|8\d\d)|Mali-G7[1-9]|Mali-G[6-9]1\d|Immortalis|Xclipse/i.test(gpu)) return 'alto';
  return 'medio';
}

export function savedLevel(): QualityLevel | null {
  const v = localStorage.getItem(KEY);
  return v === 'alto' || v === 'medio' || v === 'bajo' ? v : null;
}

export function setSavedLevel(level: QualityLevel | null) {
  if (level) localStorage.setItem(KEY, level);
  else localStorage.removeItem(KEY);
}

let current: QualitySettings | null = null;

/** Ajustes activos (detectados la primera vez que se piden). */
export function quality(): QualitySettings {
  if (!current) {
    const level = savedLevel() ?? detectLevel();
    current = { level, ...PRESETS[level] };
  }
  return current;
}

export function applyRendererQuality(r: THREE.WebGLRenderer) {
  const q = quality();
  r.setPixelRatio(Math.min(devicePixelRatio, q.maxPixelRatio));
  r.shadowMap.type = THREE.PCFShadowMap; // en r18x el PCF ya filtra con disco de Vogel según shadow.radius
}

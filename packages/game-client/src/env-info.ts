/** GPU / tarayıcı ortam bilgisi (Aşama 0 kontrol sayfasından taşındı). */
export interface GpuInfo {
  readonly webgl2: boolean;
  readonly vendor: string;
  readonly renderer: string;
  readonly maxTextureSize: number;
}

export function probeGpu(): GpuInfo {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return { webgl2: false, vendor: '-', renderer: '-', maxTextureSize: 0 };
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const vendor = dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));
  const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { webgl2: true, vendor, renderer, maxTextureSize };
}

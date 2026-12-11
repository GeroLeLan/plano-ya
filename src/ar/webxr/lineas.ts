// Líneas de medición en 3D (feedback al marcar): una cinta fina apoyada en el
// espacio AR, dibujada con WebGL directo como la retícula.
import type { CalidadSeguimiento, Punto3 } from '../ArSession';

/** Ancho de la línea en metros (1 cm se ve bien a 1–3 m). */
export const ANCHO_LINEA = 0.01;

const COLOR_FIJA: [number, number, number, number] = [1, 1, 1, 0.95];
const COLOR_EN_VIVO: Record<CalidadSeguimiento, [number, number, number, number]> = {
  buena: [0.2, 0.85, 0.4, 0.95],
  mala: [1, 0.6, 0.1, 0.95],
};

/**
 * Triángulos (x,y,z por vértice) de una cinta por cada segmento a→b.
 * La cinta es horizontal (perpendicular al eje vertical) para que se vea bien
 * sobre el piso; en un segmento vertical usa el eje X como costado.
 */
export function verticesSegmentos(segmentos: ReadonlyArray<readonly [Punto3, Punto3]>, ancho = ANCHO_LINEA): Float32Array {
  const v = new Float32Array(segmentos.length * 18);
  segmentos.forEach(([a, b], i) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    // costado = dirección × arriba, proyectado al plano horizontal
    let sx = -dz;
    let sz = dx;
    let largo = Math.hypot(sx, sz);
    if (largo < 1e-6) {
      sx = 1;
      sz = 0;
      largo = 1;
    }
    const k = ancho / 2 / largo;
    sx *= k;
    sz *= k;
    const a1 = [a.x + sx, a.y, a.z + sz];
    const a2 = [a.x - sx, a.y, a.z - sz];
    const b1 = [b.x + sx, b.y, b.z + sz];
    const b2 = [b.x - sx, b.y, b.z - sz];
    v.set([...a1, ...a2, ...b1, ...b1, ...a2, ...b2], i * 18);
  });
  return v;
}

/** Segmentos consecutivos de una polilínea. */
export function segmentosDe(puntos: readonly Punto3[]): Array<[Punto3, Punto3]> {
  const s: Array<[Punto3, Punto3]> = [];
  for (let i = 1; i < puntos.length; i++) s.push([puntos[i - 1], puntos[i]]);
  return s;
}

const VERTICES = `
attribute vec3 aPos;
uniform mat4 uProyeccion;
uniform mat4 uVista;
void main() { gl_Position = uProyeccion * uVista * vec4(aPos, 1.0); }`;

const FRAGMENTOS = `
precision mediump float;
uniform vec4 uColor;
void main() { gl_FragColor = uColor; }`;

type GL = WebGLRenderingContext | WebGL2RenderingContext;

function compilar(gl: GL, tipo: number, fuente: string): WebGLShader {
  const sh = gl.createShader(tipo);
  if (!sh) throw new Error('No se pudo crear el shader de las líneas');
  gl.shaderSource(sh, fuente);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(`Shader de las líneas: ${gl.getShaderInfoLog(sh) ?? 'error'}`);
  }
  return sh;
}

export class Lineas {
  private readonly programa: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly aPos: number;
  private readonly uProyeccion: WebGLUniformLocation | null;
  private readonly uVista: WebGLUniformLocation | null;
  private readonly uColor: WebGLUniformLocation | null;

  constructor(private readonly gl: GL) {
    const programa = gl.createProgram();
    if (!programa) throw new Error('No se pudo crear el programa de las líneas');
    gl.attachShader(programa, compilar(gl, gl.VERTEX_SHADER, VERTICES));
    gl.attachShader(programa, compilar(gl, gl.FRAGMENT_SHADER, FRAGMENTOS));
    gl.linkProgram(programa);
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
      throw new Error(`Programa de las líneas: ${gl.getProgramInfoLog(programa) ?? 'error'}`);
    }
    this.programa = programa;
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error('No se pudo crear el buffer de las líneas');
    this.buffer = buffer;
    this.aPos = gl.getAttribLocation(programa, 'aPos');
    this.uProyeccion = gl.getUniformLocation(programa, 'uProyeccion');
    this.uVista = gl.getUniformLocation(programa, 'uVista');
    this.uColor = gl.getUniformLocation(programa, 'uColor');
  }

  dibujar(
    proyeccion: Float32Array,
    vista: Float32Array,
    fijas: Float32Array,
    enVivo: Float32Array,
    calidad: CalidadSeguimiento,
  ): void {
    const gl = this.gl;
    gl.useProgram(this.programa);
    gl.uniformMatrix4fv(this.uProyeccion, false, proyeccion);
    gl.uniformMatrix4fv(this.uVista, false, vista);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(this.aPos);
    for (const [v, color] of [
      [fijas, COLOR_FIJA],
      [enVivo, COLOR_EN_VIVO[calidad]],
    ] as const) {
      if (v.length === 0) continue;
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.uniform4fv(this.uColor, color);
      gl.drawArrays(gl.TRIANGLES, 0, v.length / 3);
    }
  }

  liberar(): void {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteProgram(this.programa);
  }
}

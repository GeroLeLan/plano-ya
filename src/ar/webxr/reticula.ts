// Retícula: un anillo apoyado sobre la superficie apuntada (R1.2), con un punto
// en el centro que es exactamente lo que se marca (T1.11, R1.7).
// WebGL directo en vez de three.js: es un solo objeto y así no sumamos
// una dependencia grande (decidido por Rori en el hilo de T1.4).
import type { CalidadSeguimiento } from '../ArSession';

const RADIO_INTERNO = 0.07; // metros
export const RADIO_EXTERNO = 0.09;
/** Diámetro real del anillo: es lo que dice la etiqueta (R1.7). */
export const DIAMETRO_ANILLO = RADIO_EXTERNO * 2;
/** Punto central: 1 cm de diámetro. */
export const RADIO_PUNTO = 0.005;
const SEGMENTOS = 48;

export type ColorAnillo = CalidadSeguimiento | 'marca' | 'dudosa' | 'esquina';

const COLORES: Record<ColorAnillo, [number, number, number, number]> = {
  buena: [0.2, 0.85, 0.4, 0.9],
  mala: [1, 0.6, 0.1, 0.9],
  // Marcas ancladas (T1.7): celeste, para no confundirlas con la retícula.
  marca: [0.3, 0.75, 1, 0.95],
  dudosa: [1, 0.25, 0.25, 0.95],
  // Pegada a una esquina (T1.11, R1.8): violeta.
  esquina: [0.7, 0.4, 1, 0.95],
};

const VERTICES = `
attribute vec2 aPos;
uniform mat4 uProyeccion;
uniform mat4 uVista;
uniform mat4 uModelo;
void main() {
  // El anillo vive en el plano XZ local: en hit-test, Y es la normal de la superficie.
  gl_Position = uProyeccion * uVista * uModelo * vec4(aPos.x, 0.0, aPos.y, 1.0);
}`;

const FRAGMENTOS = `
precision mediump float;
uniform vec4 uColor;
void main() { gl_FragColor = uColor; }`;

/** Vértices del anillo como triangle strip: (externo, interno) por cada segmento. */
export function verticesAnillo(
  interno = RADIO_INTERNO,
  externo = RADIO_EXTERNO,
  segmentos = SEGMENTOS,
): Float32Array {
  const v = new Float32Array((segmentos + 1) * 4);
  for (let i = 0; i <= segmentos; i++) {
    const a = (i / segmentos) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    v.set([c * externo, s * externo, c * interno, s * interno], i * 4);
  }
  return v;
}

/** Disco del punto central como triangle fan: centro y después el borde. */
export function verticesDisco(radio = RADIO_PUNTO, segmentos = 16): Float32Array {
  const v = new Float32Array((segmentos + 2) * 2);
  for (let i = 0; i <= segmentos; i++) {
    const a = (i / segmentos) * Math.PI * 2;
    v.set([Math.cos(a) * radio, Math.sin(a) * radio], (i + 1) * 2);
  }
  return v;
}

type GL = WebGLRenderingContext | WebGL2RenderingContext;

function compilar(gl: GL, tipo: number, fuente: string): WebGLShader {
  const sh = gl.createShader(tipo);
  if (!sh) throw new Error('No se pudo crear el shader de la retícula');
  gl.shaderSource(sh, fuente);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(`Shader de la retícula: ${gl.getShaderInfoLog(sh) ?? 'error'}`);
  }
  return sh;
}

export class Reticula {
  private readonly programa: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly cantidad: number;
  private readonly bufferPunto: WebGLBuffer;
  private readonly cantidadPunto: number;
  private readonly aPos: number;
  private readonly uProyeccion: WebGLUniformLocation | null;
  private readonly uVista: WebGLUniformLocation | null;
  private readonly uModelo: WebGLUniformLocation | null;
  private readonly uColor: WebGLUniformLocation | null;

  constructor(private readonly gl: GL) {
    const programa = gl.createProgram();
    if (!programa) throw new Error('No se pudo crear el programa de la retícula');
    gl.attachShader(programa, compilar(gl, gl.VERTEX_SHADER, VERTICES));
    gl.attachShader(programa, compilar(gl, gl.FRAGMENT_SHADER, FRAGMENTOS));
    gl.linkProgram(programa);
    if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
      throw new Error(`Programa de la retícula: ${gl.getProgramInfoLog(programa) ?? 'error'}`);
    }
    this.programa = programa;

    const vertices = verticesAnillo();
    this.cantidad = vertices.length / 2;
    const buffer = gl.createBuffer();
    if (!buffer) throw new Error('No se pudo crear el buffer de la retícula');
    this.buffer = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

    const disco = verticesDisco();
    this.cantidadPunto = disco.length / 2;
    const bufferPunto = gl.createBuffer();
    if (!bufferPunto) throw new Error('No se pudo crear el buffer del punto central');
    this.bufferPunto = bufferPunto;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufferPunto);
    gl.bufferData(gl.ARRAY_BUFFER, disco, gl.STATIC_DRAW);

    this.aPos = gl.getAttribLocation(programa, 'aPos');
    this.uProyeccion = gl.getUniformLocation(programa, 'uProyeccion');
    this.uVista = gl.getUniformLocation(programa, 'uVista');
    this.uModelo = gl.getUniformLocation(programa, 'uModelo');
    this.uColor = gl.getUniformLocation(programa, 'uColor');
  }

  dibujar(
    proyeccion: Float32Array,
    vista: Float32Array,
    modelo: Float32Array,
    color: ColorAnillo,
  ): void {
    const gl = this.gl;
    gl.useProgram(this.programa);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(this.uProyeccion, false, proyeccion);
    gl.uniformMatrix4fv(this.uVista, false, vista);
    gl.uniformMatrix4fv(this.uModelo, false, modelo);
    gl.uniform4fv(this.uColor, COLORES[color]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.cantidad);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufferPunto);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, this.cantidadPunto);
  }

  liberar(): void {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteBuffer(this.bufferPunto);
    this.gl.deleteProgram(this.programa);
  }
}

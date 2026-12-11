// Formato de medidas para mostrar (NF5: métrico y en español).
// No usamos Intl/toLocaleString porque depende de los datos de locale del entorno
// y el SVG tiene que salir idéntico en la compu, en CI y en el celu (snapshots estables).

function conComa(n: number, decimales: number): string {
  // + 0 convierte -0 en 0 para no mostrar "-0,00".
  return (Math.round(n * 10 ** decimales) / 10 ** decimales + 0).toFixed(decimales).replace('.', ',');
}

/** Largo en metros con precisión de centímetro: 3.5 → "3,50 m". */
export function formatearMetros(m: number): string {
  return `${conComa(m, 2)} m`;
}

/** Superficie con dos decimales: 12.25 → "12,25 m²". */
export function formatearM2(m2: number): string {
  return `${conComa(m2, 2)} m²`;
}

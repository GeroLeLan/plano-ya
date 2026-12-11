// API pública de guardado (T1.6). La UI (T2.3) importa desde acá.
export { AlmacenProyectos, type ResumenProyecto } from './AlmacenProyectos';
export { VERSION_ACTUAL, ErrorDeFormato, migrar, aJson, desdeJson, type Migracion } from './migracion';

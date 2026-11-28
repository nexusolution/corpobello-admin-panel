// Per-treatment clinical parameter schemas for the evolución (Etapa 3, Manual
// Maestro "fichas específicas por tratamiento"). Each treatment can declare the
// structured fields its ficha captures (equipo, longitud de onda, fluencia, …),
// which the form renders dynamically with per-field "copy from history" (Andrés'
// 2026-11-27 prototype). Values are stored as text in evoluciones.clinical_params
// (jsonb), so adding a field or a treatment needs NO migration.
//
// These definitions are the REFERENCE set taken verbatim from Andrés' prototype.
// The Manual-Maestro end state moves this registry into Autogestión (configurable
// per treatment + an equipment library); the storage (jsonb) and the form stay the
// same, so that change only swaps the SOURCE of these arrays. A treatment with no
// schema here keeps the plain free-text "Observaciones" ficha.

export type FichaField = {
  key: string
  label: string
}

// Keyed by the SAME treatment slug the rest of the system uses (treatment_catalog,
// turnos, evoluciones.treatment_slug). Depilación láser = 'depilacion-laser'.
export const FICHA_SCHEMAS: Record<string, readonly FichaField[]> = {
  'depilacion-laser': [
    { key: 'zona', label: 'Zona tratada' },
    { key: 'equipo', label: 'Equipo' },
    { key: 'cabezal', label: 'Cabezal' },
    { key: 'longitud_onda', label: 'Longitud de onda' },
    { key: 'modo', label: 'Modo' },
    { key: 'fluencia', label: 'Fluencia (J/cm²)' },
    { key: 'energia', label: 'Energía acumulada (kJ)' },
  ],
}

/** The structured clinical fields for a treatment slug (empty when it has none). */
export function fichaSchemaFor(slug: string | null): readonly FichaField[] {
  if (!slug) return []
  return FICHA_SCHEMAS[slug] ?? []
}

/** True when the treatment captures structured clinical parameters. */
export function hasFichaSchema(slug: string | null): boolean {
  return fichaSchemaFor(slug).length > 0
}

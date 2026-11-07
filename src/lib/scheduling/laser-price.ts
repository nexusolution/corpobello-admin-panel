import type { LaserRulesJson } from '@/lib/data/quoting-defaults'
import { LASER_DEFAULT } from '@/lib/data/quoting-defaults'
import { fetchQuotingConfig, type LaserRulesConfig } from '@/lib/data/quoting-config'
import { computeLaserDuration, type LaserDurationConfig, type LaserSex } from './laser-duration'

export const LASER_PRICE_KEY_BY_ZONE: Record<LaserSex, Record<string, string>> = {
  mujer: {
    rostro: 'ROSTRO_MUJ',
    'medio-rostro': 'MEDIO_ROSTRO_MUJ',
    frente: 'FRENTE_MUJ',
    entrecejo: 'ENTRECEJO_MUJ',
    cejas: 'CEJAS_MUJ',
    'cejas-entrecejo': 'CEJAS_ENT_MUJ',
    mejillas: 'MEJILLAS_MUJ',
    patillas: 'PATILLAS_MUJ',
    bozo: 'BOZO_MUJ',
    menton: 'MENTON_MUJ',
    submenton: 'SUBMENTON_MUJ',
    cuello: 'CUELLO_MUJ',
    nuca: 'NUCA_MUJ',
    escote: 'ESCOTE_MUJ',
    mamas: 'MAMAS_MUJ',
    pezones: 'PEZON_MUJ',
    hombros: 'HOMBROS_MUJ',
    axilas: 'AXI_MUJ',
    'brazos-completos': 'BRAZOS_MUJ',
    antebrazos: 'ANTEBR_MUJ',
    manos: 'MANOS_MUJ',
    'dedos-manos': 'DEDOS_MUJ',
    'abdomen-completo': 'ABDOMEN_MUJ',
    'linea-alba': 'LINEA_ALBA_MUJ',
    'espalda-completa': 'ESP_COMP_MUJ',
    'espalda-alta': 'ESP_ALTA_MUJ',
    'espalda-baja': 'ESP_BAJA_MUJ',
    'espalda-superior-hombros': 'ESP_SUP_HOMBROS_MUJ',
    'cavado-simple': 'CAV_SIMPL_MUJ',
    'cavado-completo': 'CAV_COMPL_MUJ',
    'cavado-completo-extendido': 'CAV_COMP_EXT_MUJ',
    'labios-genitales': 'LABIOS_MUJ',
    gluteos: 'GLUTEOS_MUJ',
    'tira-de-cola': 'TIRA_COLA_MUJ',
    cadera: 'CADERA_MUJ',
    'piernas-completas': 'PIERNAS_MUJ',
    'media-pierna-superior': 'MP_SUP_MUJ',
    'media-pierna-inferior': 'MP_INF_MUJ',
    empeine: 'EMPEINE_MUJ',
    pies: 'PIES_MUJ',
  },
  varon: {
    rostro: 'ROSTRO_COMP_HOM',
    cuello: 'CUELLO_HOM',
    barba: 'BARBA_HOM',
    bigote: 'BIGOTE_HOM',
    axilas: 'AXI_HOM',
    'cavado-masculino': 'CAVADO_HOM',
    'tira-de-cola': 'TIRA_HOM',
    gluteos: 'GLUTEOS_HOM',
    'piernas-completas': 'PIERNAS_HOM',
    'media-pierna-superior': 'MPS_HOM',
    'media-pierna-inferior': 'MP_HOM',
    'brazos-completos': 'BRAZOS_HOM',
    antebrazos: 'ANTEBR_HOM',
    'torax-completo': 'TORAX_HOM',
    pecho: 'PECHO_HOM',
    abdomen: 'ABDOMEN_HOM',
    'espalda-completa': 'ESP_COMP_HOM',
    'espalda-baja': 'ESP_BAJA_HOM',
    'espalda-alta': 'ESP_ALTA_HOM',
    'espalda-alta-hombros': 'ESP_ALTA_HOMBROS_HOM',
    'espalda-alta-nuca-cuello': 'ESP_ALTA_NUCA_CUELLO_HOM',
    hombros: 'HOMBROS_HOM',
    empeine: 'EMPEINE_HOM',
    dedos: 'DEDOS_HOM',
    manos: 'MANOS_HOM',
    nuca: 'NUCA_HOM',
    submenton: 'SUB_MENTON_HOM',
    frente: 'FRENTE_HOM',
    orejas: 'OREJAS_HOM',
    pomulos: 'POMULOS_HOM',
  },
}

export interface LaserPriceLine {
  zone: string
  label: string
  price: number | null
}

export interface LaserPriceResult {
  listTotal: number
  efectivoTotal: number
  efectivoDiscount: number
  lines: LaserPriceLine[]
  unpriced: string[]
}

export function computeLaserPrice(
  sex: LaserSex,
  selected: readonly string[],
  durationConfig: LaserDurationConfig,
  priceConfig: LaserRulesJson,
): LaserPriceResult {
  const efectivoDiscount = priceConfig.efectivoDiscount ?? 0
  const normalized = computeLaserDuration(sex, selected, durationConfig).normalizedZones
  if (normalized.length === 0) {
    return { listTotal: 0, efectivoTotal: 0, efectivoDiscount, lines: [], unpriced: [] }
  }
  const priceByKey = new Map(priceConfig.zones.map((z) => [z.key, z.pricePerSession]))
  const keyMap = LASER_PRICE_KEY_BY_ZONE[sex]
  const labelByPriceKey = new Map(priceConfig.zones.map((z) => [z.key, z.label]))

  const lines: LaserPriceLine[] = []
  const unpriced: string[] = []
  let listTotal = 0
  for (const zone of normalized) {
    const priceKey = keyMap[zone]
    const price = priceKey != null ? priceByKey.get(priceKey) ?? null : null
    if (price == null) unpriced.push(zone)
    else listTotal += price
    lines.push({
      zone,
      label: (priceKey != null ? labelByPriceKey.get(priceKey) : undefined) ?? zone,
      price,
    })
  }
  const efectivoTotal = Math.round(listTotal * (1 - efectivoDiscount))
  return { listTotal, efectivoTotal, efectivoDiscount, lines, unpriced }
}

export async function fetchLaserPriceConfig(): Promise<LaserRulesJson> {
  try {
    const { config } = await fetchQuotingConfig<LaserRulesConfig>('laser')
    if (config && Array.isArray(config.zones) && config.zones.length > 0) return config
  } catch {
  }
  return LASER_DEFAULT
}

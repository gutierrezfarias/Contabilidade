export type TaxIdentifierType = 'cpf' | 'cnpj' | 'unknown'

const PRESENTATION_CHARACTERS = /[.\-/\s]/
const CPF_PATTERN = /^\d{11}$/
const CNPJ_PATTERN = /^[A-Z0-9]{12}\d{2}$/
const CNPJ_FIRST_DIGIT_WEIGHTS = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
const CNPJ_SECOND_DIGIT_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

function removeAllowedPresentation(value: string) {
  if (typeof value !== 'string') {
    throw new Error('Identificador fiscal deve ser uma string.')
  }
  let normalized = ''

  for (const character of value.trim().toUpperCase()) {
    if (PRESENTATION_CHARACTERS.test(character)) continue
    if (!/[A-Z0-9]/.test(character)) {
      throw new Error(`Caractere "${character}" nao permitido no identificador fiscal.`)
    }
    normalized += character
  }

  return normalized
}

export function normalizeCpf(value: string) {
  const normalized = removeAllowedPresentation(value)
  if (/[A-Z]/.test(normalized)) {
    throw new Error('CPF deve conter somente numeros.')
  }
  return normalized
}

export function normalizeCnpj(value: string) {
  return removeAllowedPresentation(value)
}

export function detectTaxIdentifierType(value: string): TaxIdentifierType {
  let normalized: string
  try {
    normalized = removeAllowedPresentation(value)
  } catch {
    return 'unknown'
  }

  if (/[A-Z]/.test(normalized)) return CNPJ_PATTERN.test(normalized) ? 'cnpj' : 'unknown'
  if (CPF_PATTERN.test(normalized)) return 'cpf'
  if (CNPJ_PATTERN.test(normalized)) return 'cnpj'
  return 'unknown'
}

export function normalizeTaxIdentifier(value: string) {
  const type = detectTaxIdentifierType(value)
  if (type === 'cpf') return normalizeCpf(value)
  if (type === 'cnpj') return normalizeCnpj(value)
  throw new Error('Informe um CPF ou CNPJ com formato valido.')
}

export function formatCpf(value: string) {
  const cpf = normalizeCpf(value).slice(0, 11)
  return cpf.replace(
    /^(\d{0,3})(\d{0,3})(\d{0,3})(\d{0,2}).*/,
    (_, first: string, second: string, third: string, fourth: string) =>
      [first, second && `.${second}`, third && `.${third}`, fourth && `-${fourth}`]
        .filter(Boolean)
        .join(''),
  )
}

/** Formata um CNPJ completo e valido. Nao deve ser usado em eventos onChange. */
export function formatCnpj(value: string) {
  const cnpj = normalizeCnpj(value)
  if (!cnpj) return ''
  if (!isValidCnpj(cnpj)) {
    throw new Error('CNPJ invalido.')
  }
  return cnpj.replace(
    /^([A-Z0-9]{2})([A-Z0-9]{3})([A-Z0-9]{3})([A-Z0-9]{4})(\d{2})$/,
    '$1.$2.$3/$4-$5',
  )
}

/**
 * Mascara tolerante para digitacao. Caracteres invalidos sao ignorados, mas
 * excesso canonico e preservado para que a validacao de tamanho possa acusa-lo.
 */
export function formatCnpjInput(value: string) {
  if (typeof value !== 'string') return ''
  const canonical = [...value.toUpperCase()]
    .filter((character) => /[A-Z0-9]/.test(character))
    .join('')

  if (canonical.length > 14) return canonical
  const first = canonical.slice(0, 2)
  const second = canonical.slice(2, 5)
  const third = canonical.slice(5, 8)
  const fourth = canonical.slice(8, 12)
  const fifth = canonical.slice(12, 14)
  return [first, second && `.${second}`, third && `.${third}`, fourth && `/${fourth}`, fifth && `-${fifth}`]
    .filter(Boolean)
    .join('')
}

function cnpjCharacterValue(character: string) {
  return character.charCodeAt(0) - 48
}

function calculateCnpjDigit(base: string, weights: number[]) {
  const sum = [...base].reduce(
    (total, character, index) => total + cnpjCharacterValue(character) * weights[index],
    0,
  )
  const remainder = sum % 11
  return remainder < 2 ? 0 : 11 - remainder
}

export function isValidCnpj(value: string) {
  let cnpj: string
  try {
    cnpj = normalizeCnpj(value)
  } catch {
    return false
  }

  if (!CNPJ_PATTERN.test(cnpj) || /^([0-9])\1{13}$/.test(cnpj)) return false
  const firstDigit = calculateCnpjDigit(cnpj.slice(0, 12), CNPJ_FIRST_DIGIT_WEIGHTS)
  const secondDigit = calculateCnpjDigit(
    `${cnpj.slice(0, 12)}${firstDigit}`,
    CNPJ_SECOND_DIGIT_WEIGHTS,
  )
  return cnpj.endsWith(`${firstDigit}${secondDigit}`)
}

export function isValidCpf(value: string) {
  let cpf: string
  try {
    cpf = normalizeCpf(value)
  } catch {
    return false
  }

  if (!CPF_PATTERN.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false

  const digit = (length: number) => {
    const sum = cpf
      .slice(0, length)
      .split('')
      .reduce((total, number, index) => total + Number(number) * (length + 1 - index), 0)
    const remainder = (sum * 10) % 11
    return remainder === 10 ? 0 : remainder
  }

  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10])
}

/**
 * Compara apenas a representacao canonica. Nao substitui isValidCnpj e nao
 * autoriza, isoladamente, persistencia ou integracao externa.
 */
export function taxIdentifiersEqual(left: string, right: string) {
  try {
    return normalizeTaxIdentifier(left) === normalizeTaxIdentifier(right)
  } catch {
    return false
  }
}

/** Verifica apenas o formato numerico requerido por uma capability; nao valida DV. */
export function isNumericCnpj(value: string) {
  try {
    return /^\d{14}$/.test(normalizeCnpj(value))
  } catch {
    return false
  }
}

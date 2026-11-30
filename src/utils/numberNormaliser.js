const REGIONAL_DIGIT_OFFSET_PAIRS = [
  [0x0966, 0x096f], // Devanagari ०-९
  [0x0be6, 0x0bef], // Tamil ௦-௯
  [0x0ce6, 0x0cef], // Kannada ೦-೯
  [0x09e6, 0x09ef], // Bengali ০-৯
]

const NUMBER_WORDS = {
  // 0
  zero: 0,
  shunya: 0,
  // 1
  ek: 1,
  one: 1,
  onnu: 1,
  ondu: 1,
  ak: 1,
  // 2
  do: 2,
  two: 2,
  rendu: 2,
  eradu: 2,
  dui: 2,
  // 3
  teen: 3,
  three: 3,
  moonu: 3,
  mooru: 3,
  tin: 3,
  // 4
  chaar: 4,
  char: 4,
  four: 4,
  naalu: 4,
  nalku: 4,
  // 5
  paanch: 5,
  panch: 5,
  five: 5,
  anchu: 5,
  aidu: 5,
  pach: 5,
  // 6
  chhe: 6,
  che: 6,
  six: 6,
  aaru: 6,
  chhoy: 6,
  // 7
  saat: 7,
  sat: 7,
  seven: 7,
  ezhu: 7,
  elu: 7,
  // 8
  aath: 8,
  at: 8,
  eight: 8,
  ettu: 8,
  enthu: 8,
  // 9
  nau: 9,
  nine: 9,
  onpathu: 9,
  ombattu: 9,
  noy: 9,
  // 10
  das: 10,
  ten: 10,
  pattu: 10,
  hattu: 10,
  dosh: 10,
  // Teens
  gyarah: 11,
  eleven: 11,
  barah: 12,
  twelve: 12,
  terah: 13,
  thirteen: 13,
  chaudah: 14,
  fourteen: 14,
  pandrah: 15,
  fifteen: 15,
  solah: 16,
  sixteen: 16,
  satrah: 17,
  seventeen: 17,
  atharah: 18,
  eighteen: 18,
  unnees: 19,
  nineteen: 19,
  // Tens
  bees: 20,
  twenty: 20,
  iruvathu: 20,
  ippattu: 20,
  kuri: 20,
  pachees: 25,
  pachis: 25,
  tees: 30,
  thirty: 30,
  muppathu: 30,
  muvattu: 30,
  tirish: 30,
  chalis: 40,
  chaalis: 40,
  forty: 40,
  narpathu: 40,
  nalavattu: 40,
  chollish: 40,
  pachaas: 50,
  pachas: 50,
  fifty: 50,
  aimbathu: 50,
  aivattu: 50,
  ponchash: 50,
  saath: 60,
  sixty: 60,
  aruvathu: 60,
  aravattu: 60,
  shat: 60,
  sattar: 70,
  seventy: 70,
  ezhuvathu: 70,
  eppattu: 70,
  shottor: 70,
  assi: 80,
  eighty: 80,
  enbathu: 80,
  embattu: 80,
  ashi: 80,
  nabbe: 90,
  ninety: 90,
  thonnooru: 90,
  tombattu: 90,
  nobboi: 90,
}

const SCALE_WORDS = {
  sau: 100,
  hundred: 100,
  hazaar: 1000,
  hajar: 1000,
  thousand: 1000,
  k: 1000,
  lakh: 100000,
  lac: 100000,
}

const STANDALONE_FRACTIONS = {
  aadha: 0.5,
  half: 0.5,
  dedh: 1.5,
  dhai: 2.5,
  adhai: 2.5,
}

const PREFIX_FRACTIONS = {
  saade: 0.5,
  sadhe: 0.5,
  paune: -0.25,
  sawa: 0.25,
}

/**
 * Converts regional Indic numerals (Devanagari, Tamil, Kannada, Bengali) to ASCII digits.
 *
 * @param {string} text
 * @returns {string}
 */
export function normalizeIndianDigits(text) {
  if (!text || typeof text !== 'string') return ''
  let result = ''
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    let replaced = false
    for (const [start, end] of REGIONAL_DIGIT_OFFSET_PAIRS) {
      if (code >= start && code <= end) {
        result += String(code - start)
        replaced = true
        break
      }
    }
    if (!replaced) {
      result += text[i]
    }
  }
  return result
}

function tokenizeForNumbers(text) {
  const ascii = normalizeIndianDigits(text)
    // Remove commas inside digits (e.g. 4,200 -> 4200, 1,25,000 -> 125000)
    .replace(/(\d),(?=\d)/g, '$1')
    // Separate attached 'k' scale on digits (e.g. 2.5k -> 2.5 k)
    .replace(/(\d+(?:\.\d+)?)\s*(k)\b/gi, '$1 $2')
    // Normalize hyphenated English numbers like twenty-five -> twenty five
    .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(one|two|three|four|five|six|seven|eight|nine)\b/gi, '$1 $2')

  const tokens = []
  const tokenRegex = /[a-zA-Z]+|\d+(?:\.\d+)?|₹/g
  let match
  while ((match = tokenRegex.exec(ascii)) !== null) {
    tokens.push({
      raw: match[0],
      word: match[0].toLowerCase(),
      start: match.index,
      end: match.index + match[0].length,
    })
  }
  return { ascii, tokens }
}

function readBaseNumber(tokens, idx) {
  const token = tokens[idx]
  if (!token) return null

  if (/^\d+(?:\.\d+)?$/.test(token.raw)) {
    return { value: Number(token.raw), consumed: 1 }
  }

  if (Object.hasOwn(STANDALONE_FRACTIONS, token.word)) {
    return { value: STANDALONE_FRACTIONS[token.word], consumed: 1 }
  }

  if (Object.hasOwn(PREFIX_FRACTIONS, token.word)) {
    const offset = PREFIX_FRACTIONS[token.word]
    const next = tokens[idx + 1]
    if (!next) return null

    if (/^\d+(?:\.\d+)?$/.test(next.raw)) {
      return { value: Number(next.raw) + offset, consumed: 2 }
    }
    if (Object.hasOwn(NUMBER_WORDS, next.word)) {
      return { value: NUMBER_WORDS[next.word] + offset, consumed: 2 }
    }
    // e.g. "sawa sau" -> 1.25 * 100 (return 1.25 and let scale apply!)
    if (Object.hasOwn(SCALE_WORDS, next.word)) {
      return { value: 1 + offset, consumed: 1 }
    }
    return null
  }

  if (Object.hasOwn(NUMBER_WORDS, token.word)) {
    let val = NUMBER_WORDS[token.word]
    let consumed = 1
    // Handle compound English tens + units (e.g. "twenty five" -> 25)
    if (val >= 20 && val <= 90 && val % 10 === 0) {
      const next = tokens[idx + 1]
      if (next && Object.hasOwn(NUMBER_WORDS, next.word)) {
        const unit = NUMBER_WORDS[next.word]
        if (unit >= 1 && unit <= 9) {
          val += unit
          consumed = 2
        }
      }
    }
    return { value: val, consumed }
  }

  return null
}

/**
 * Parses spoken numbers, fractions, Indian scales, and digits from text.
 *
 * @param {string} text
 * @returns {Array<{ value: number, raw: string, start: number, end: number }>}
 */
export function parseSpokenNumbers(text) {
  if (!text || typeof text !== 'string') return []
  const { ascii, tokens } = tokenizeForNumbers(text)
  const results = []

  let i = 0
  while (i < tokens.length) {
    const base = readBaseNumber(tokens, i)
    if (!base) {
      // Handle bare scale like "sau" -> 100 or "hazaar" -> 1000 if not preceded by base
      if (
        Object.hasOwn(SCALE_WORDS, tokens[i].word) &&
        tokens[i].word !== 'k'
      ) {
        results.push({
          value: SCALE_WORDS[tokens[i].word],
          raw: tokens[i].raw,
          start: tokens[i].start,
          end: tokens[i].end,
        })
      }
      i += 1
      continue
    }

    const start = tokens[i].start
    let total = 0
    let current = base.value
    let cursor = i + base.consumed
    let usedScale = false

    while (cursor < tokens.length) {
      const gap = ascii.slice(tokens[cursor - 1].end, tokens[cursor].start)
      if (/[^\s]/.test(gap)) break

      const tok = tokens[cursor]
      if (Object.hasOwn(SCALE_WORDS, tok.word)) {
        const scale = SCALE_WORDS[tok.word]
        total += current * scale
        current = 0
        usedScale = true
        cursor += 1

        // Shorthand "k" (e.g. "3k, 4 piece") never compounds with trailing numbers.
        if (tok.word === 'k' || cursor >= tokens.length) {
          break
        }

        const nextGap = ascii.slice(tokens[cursor - 1].end, tokens[cursor].start)
        if (/[^\s]/.test(nextGap)) break

        // Look ahead for trailing component like "do hazaar paanch sau" or "2 hazaar 400"
        const nextTok = tokens[cursor]
        const isFractionToken =
          Object.hasOwn(PREFIX_FRACTIONS, nextTok.word) ||
          Object.hasOwn(STANDALONE_FRACTIONS, nextTok.word)

        if (!isFractionToken) {
          const nextBase = readBaseNumber(tokens, cursor)
          if (nextBase) {
            const afterIdx = cursor + nextBase.consumed
            const afterNext = tokens[afterIdx]
            const afterGap = afterNext
              ? ascii.slice(tokens[afterIdx - 1].end, afterNext.start)
              : ''
            if (
              afterNext &&
              !/[^\s]/.test(afterGap) &&
              Object.hasOwn(SCALE_WORDS, afterNext.word)
            ) {
              const nextScale = SCALE_WORDS[afterNext.word]
              if (nextScale < scale) {
                total += nextBase.value * nextScale
                cursor += nextBase.consumed + 1
                continue
              }
            } else if (nextBase.value >= 10 && nextBase.value < scale) {
              total += nextBase.value
              cursor += nextBase.consumed
            }
          }
        }
        continue
      }
      break
    }

    const value = usedScale ? total + current : base.value
    const end = tokens[cursor - 1].end
    const raw = tokens
      .slice(i, cursor)
      .map((t) => t.raw)
      .join(' ')

    results.push({ value, raw, start, end })
    i = cursor
  }

  return results
}

const PRICE_CONTEXT_BEFORE =
  /(?:price|rate|daam|keemat|cost|mrp|amount|worth|vilai|bele|₹|rs\.?|inr)\s*(?:is|hai|hoga|around|approx|lagbhag|:|-)?\s*$/i

const PRICE_CONTEXT_AFTER =
  /^\s*(?:₹|rupaye|rupay|rupees?|rs\.?|inr|taka|roopai|ka\b|mein\b|each\b|per\s+piece\b)/i

const NON_PRICE_UNIT_AFTER =
  /^\s*(?:piece|pieces|pcs?|units?|sets?|boxes?|packets?|jars?|pairs?|din|days?|naal|dina|hafta|hafte|weeks?|m|mtrs?|meters?|metres?|cm|mm|inch|inches|ft|feet|kg|kgs?|g|gm|grams?|ml|l|litres?|liters?)\b/i

const DISJUNCTION_BETWEEN = /^\s*(?:ya|or|\/|-|to|se)\s*$/i

/**
 * Extracts price candidates from spoken/normalized text and flags ambiguity
 * when multiple price candidates appear (e.g., "4,200 ya 4,500").
 *
 * @param {string} text
 * @returns {{ candidates: number[], ambiguous: boolean, primaryPrice: number | null }}
 */
export function extractPriceCandidates(text) {
  if (!text || typeof text !== 'string') {
    return { candidates: [], ambiguous: false, primaryPrice: null }
  }

  const ascii = normalizeIndianDigits(text).replace(/(\d),(?=\d)/g, '$1')
  const parsed = parseSpokenNumbers(ascii)
  if (parsed.length === 0) {
    return { candidates: [], ambiguous: false, primaryPrice: null }
  }

  const explicitCandidates = []
  const explicitIndices = new Set()

  for (let idx = 0; idx < parsed.length; idx += 1) {
    const num = parsed[idx]
    const before = ascii.slice(Math.max(0, num.start - 32), num.start)
    const after = ascii.slice(num.end, Math.min(ascii.length, num.end + 28))

    if (NON_PRICE_UNIT_AFTER.test(after)) {
      continue
    }

    const hasBeforeCue = PRICE_CONTEXT_BEFORE.test(before)
    const hasAfterCue = PRICE_CONTEXT_AFTER.test(after)

    if (hasBeforeCue || hasAfterCue) {
      explicitCandidates.push(num.value)
      explicitIndices.add(idx)

      // Check immediately chained alternative price (e.g. "4200 ya 4500", "4200 or 4500")
      if (idx + 1 < parsed.length) {
        const nextNum = parsed[idx + 1]
        const between = ascii.slice(num.end, nextNum.start)
        const nextAfter = ascii.slice(
          nextNum.end,
          Math.min(ascii.length, nextNum.end + 28)
        )
        if (
          DISJUNCTION_BETWEEN.test(between) &&
          !NON_PRICE_UNIT_AFTER.test(nextAfter)
        ) {
          explicitCandidates.push(nextNum.value)
          explicitIndices.add(idx + 1)
        }
      }
    }
  }

  // Also detect standalone paired alternatives like "4,200 ya 4,500" even without explicit currency word
  if (explicitCandidates.length === 0) {
    for (let idx = 0; idx < parsed.length - 1; idx += 1) {
      const curr = parsed[idx]
      const next = parsed[idx + 1]
      const between = ascii.slice(curr.end, next.start)
      const currAfter = ascii.slice(curr.end, curr.end + 24)
      const nextAfter = ascii.slice(next.end, next.end + 24)

      if (
        DISJUNCTION_BETWEEN.test(between) &&
        curr.value >= 20 &&
        next.value >= 20 &&
        !NON_PRICE_UNIT_AFTER.test(currAfter) &&
        !NON_PRICE_UNIT_AFTER.test(nextAfter)
      ) {
        explicitCandidates.push(curr.value, next.value)
        break
      }
    }
  }

  // Check if an earlier paired number preceded an explicit currency suffix ("4200 ya 4500 rupaye")
  if (explicitCandidates.length === 1) {
    const onlyIdx = [...explicitIndices][0]
    if (onlyIdx > 0) {
      const prev = parsed[onlyIdx - 1]
      const curr = parsed[onlyIdx]
      const between = ascii.slice(prev.end, curr.start)
      const prevAfter = ascii.slice(prev.end, prev.end + 24)
      if (
        DISJUNCTION_BETWEEN.test(between) &&
        !NON_PRICE_UNIT_AFTER.test(prevAfter)
      ) {
        explicitCandidates.unshift(prev.value)
      }
    }
  }

  const deduped = [...new Set(explicitCandidates.map((n) => Math.round(n)))]

  return {
    candidates: deduped,
    ambiguous: deduped.length > 1,
    primaryPrice: deduped.length > 0 ? deduped[0] : null,
  }
}

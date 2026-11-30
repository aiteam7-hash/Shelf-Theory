// Without Gemini, spoken Hindi and Kannada are turned into the English sentences the assistant already understands
// ("sold 5 banana chips today"). shortcut: a keyword and number table, not translation; Gemini replaces it when a key is set.

export type Lang = 'en-IN' | 'hi-IN' | 'kn-IN'

const DIGITS: Record<string, string> = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9', '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9' }

// \b only knows ASCII letters; these boundaries also respect Devanagari and Kannada letters and vowel signs
const w = (alts: string) => new RegExp(String.raw`(?<![\p{L}\p{M}])(?:` + alts + String.raw`)(?![\p{L}\p{M}])`, 'gu')

const NUMBERS: [RegExp, string][] = [
  // Hindi (Devanagari and Latin), longest first so "पंद्रह" is not read as "पांच"
  [w('बीस|bees'), '20'], [w('पंद्रह|pandrah'), '15'], [w('बारह|barah'), '12'], [w('दस|das'), '10'], [w('नौ|nau'), '9'], [w('आठ|aath'), '8'], [w('सात|saat'), '7'], [w('छह|छः|chhah'), '6'], [w('पांच|पाँच|paanch|panch'), '5'], [w('चार|char'), '4'], [w('तीन|teen'), '3'], [w('दो'), '2'], [w('एक|ek'), '1'],
  // Kannada
  [w('ಇಪ್ಪತ್ತು|ippattu'), '20'], [w('ಹತ್ತು|hattu'), '10'], [w('ಒಂಬತ್ತು|ombattu'), '9'], [w('ಎಂಟು|entu'), '8'], [w('ಏಳು|elu'), '7'], [w('ಆರು|aaru'), '6'], [w('ಐದು|aidu'), '5'], [w('ನಾಲ್ಕು|naalku'), '4'], [w('ಮೂರು|mooru'), '3'], [w('ಎರಡು|eradu'), '2'], [w('ಒಂದು|ondu'), '1'],
]

const WORDS: [RegExp, string][] = [
  [w('बेच दिए|बेचे|बेचा|बिके|बिका|becha|beche|bike|bika'), ' sold '],
  [w('बचे|बाकी|bache|baaki|baki'), ' left '],
  [w('खराब|टूटे|टूटा|kharab|toote|toota'), ' damaged '],
  [w('वापस|लौटा|vapas|wapas'), ' return '],
  [w('कुल|kul'), ' in total '],
  [w('आज|aaj'), ' today '],
  [w('पैकेट'), ' packets '],
  [w('ಮಾರಾಟ ಆಯಿತು|ಮಾರಾಟವಾಯಿತು|ಮಾರಿದೆ|ಮಾರಾಟ|maaride|maratavayitu|marata'), ' sold '],
  [w('ಉಳಿದಿವೆ|ಉಳಿದ|ulidive|ulida'), ' left '],
  [w('ಹಾಳಾಗಿದೆ|ಹಾಳಾದ|haalagide|haalada'), ' damaged '],
  [w('ಹಿಂತಿರುಗಿಸಿ|ವಾಪಸ್|hintirugisi|vaapas'), ' return '],
  [w('ಇವತ್ತು|ಇಂದು|ivattu|indu'), ' today '],
  [w('ಒಟ್ಟು|ottu'), ' in total '],
  [w('ಬಾಳೆಹಣ್ಣಿನ ಚಿಪ್ಸ್|ಬನಾನಾ ಚಿಪ್ಸ್|केले के चिप्स|बनाना चिप्स'), ' banana chips '],
  [w('ಕುಕೀಸ್|ಬಿಸ್ಕತ್|कुकीज़|कुकीज|बिस्कुट'), ' cookies '],
]

/** Rewrite a Hindi or Kannada sentence into the English keywords and digits parseAssistant reads. English passes through. */
export function normalizeCommand(text: string, lang: Lang): string {
  let t = text.replace(/[०-९೦-೯]/g, (d) => DIGITS[d] ?? d).toLowerCase()
  if (lang === 'en-IN') return t
  for (const [re, n] of NUMBERS) t = t.replace(re, ` ${n} `)
  for (const [re, word] of WORDS) t = t.replace(re, word)
  // "5 sold" (Hindi and Kannada put the verb last) reads as "sold 5"
  t = t.replace(/(\d+)\s+((?:[a-z]+\s+){0,3}?)sold/g, 'sold $1 $2')
  return t.replace(/\s+/g, ' ').trim()
}

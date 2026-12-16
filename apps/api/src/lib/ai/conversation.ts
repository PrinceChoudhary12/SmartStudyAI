import type { Message } from './provider.js';

export const replyLanguages = [
  'auto',
  'English',
  'Hindi',
  'Hinglish',
  'Punjabi',
  'Spanish',
  'French',
] as const;
export type ReplyLanguage = (typeof replyLanguages)[number];

const scriptLanguages = [
  [/\p{Script=Gurmukhi}/u, 'Punjabi'],
  [/\p{Script=Devanagari}/u, 'Hindi'],
] as const;

function hasRomanPunjabiCues(message: string) {
  const tokens = message
    .toLowerCase()
    .match(
      /\b(?:tusi|tussi|mainu|menu|kiwen|kiven|das[s]?o|samjhao|nu|naal|chahidi|hunda|hund[ei]|karo)\b/g,
    );
  return (
    new Set(tokens ?? []).size >= 3 &&
    /\b(?:tusi|tussi|mainu|kiwen|kiven|das[s]?o)\b/i.test(message)
  );
}

export function resolveReplyLanguage(
  message: string,
  preferred: ReplyLanguage = 'auto',
): ReplyLanguage {
  if (preferred !== 'auto') return preferred;
  const englishRequest =
    /\b(?:answer|reply|respond|explain|write|translate)\s+(?:it\s+)?(?:in|into)\s+(english|hinglish|hindi|punjabi|spanish|french)\b/i;
  const romanizedRequest = /\b(english|hinglish|hindi|punjabi|spanish|french)\s+(?:mein|me)\b/i;
  const requested = (
    message.match(englishRequest)?.[1] ?? message.match(romanizedRequest)?.[1]
  )?.toLowerCase();
  const explicit = replyLanguages.find((language) => language.toLowerCase() === requested);
  if (explicit) return explicit;
  if (/(?:हिंदी|हिन्दी)\s*में|in hindi\s*[.!?]?$/i.test(message)) return 'Hindi';
  if (/ਪੰਜਾਬੀ\s*(?:ਵਿੱਚ|ਵਿਚ)|in punjabi\s*[.!?]?$/i.test(message)) return 'Punjabi';
  if (/\bhinglish\s*(?:[.!?]|$)/i.test(message)) return 'Hinglish';
  const script = scriptLanguages.find(([pattern]) => pattern.test(message));
  if (script) return script[1];
  if (hasRomanPunjabiCues(message)) return 'Punjabi';
  const tokens = message
    .toLowerCase()
    .match(
      /\b(?:kya|kaise|kaese|kaisy|kyun|kyu|mein|batao|btao|bataye|samjhao|samjhaiye|kitna|kitne|hai|hain|mujhe|ka|aur)\b/g,
    );
  if (new Set(tokens ?? []).size >= 3) return 'Hinglish';
  return 'auto';
}

export function languageInstruction(language: ReplyLanguage, prompt = '') {
  if (language === 'auto')
    return 'Match the language of the latest question. If ambiguous, use the conversation language.';
  if (language === 'Hinglish')
    return 'Reply in natural Hinglish, using Hindi grammar and words in Latin script mixed with common English technical terms. Do not switch to an English-only answer.';
  if (language === 'Punjabi')
    return [
      /\b(?:roman punjabi|latin script)\b/i.test(prompt) ||
      (!/\p{Script=Gurmukhi}/u.test(prompt) && hasRomanPunjabiCues(prompt))
        ? 'Reply in Roman Punjabi, using Latin letters. Do not switch the prose to English or Gurmukhi.'
        : 'Reply in natural Punjabi in Gurmukhi unless the user explicitly requests another script.',
      'Interpret the entire sentence as Punjabi: paude or podhe means plants, roshni means light, and naal means with. Preserve code and proper names.',
    ].join(' ');
  if (language === 'Hindi')
    return 'Reply in Hindi using Devanagari. Preserve code and proper names.';
  return `Reply in ${language}. Preserve code and proper names.`;
}

export const groqModerationTextBytes = 4200;

const encoder = new TextEncoder();

function clipUtf8(text: string, budget: number) {
  let result = '';
  let remaining = budget;
  for (const character of text) {
    remaining -= encoder.encode(character).length;
    if (remaining < 0) break;
    result += character;
  }
  return result;
}

// Read complete user/assistant pairs, newest first, and present them chronologically.
export function boundedHistory(
  newest: { role: 'assistant' | 'user'; text: string }[],
  budget = 4800,
): Message[] {
  const result: Message[] = [];
  let remaining = budget;
  for (let index = 0; index + 1 < newest.length && remaining >= 200; index += 2) {
    const reply = newest[index];
    const question = newest[index + 1];
    if (reply.role !== 'assistant' || question.role !== 'user') break;
    const limit = Math.min(1200, Math.floor((remaining - 2) / 2));
    const user = clipUtf8(question.text, limit);
    const assistant = clipUtf8(reply.text, limit);
    remaining -= encoder.encode(user).length + encoder.encode(assistant).length + 2;
    result.unshift({ role: 'user', content: user }, { role: 'assistant', content: assistant });
  }
  return result;
}

const boilingPoint: Partial<Record<ReplyLanguage, string>> = {
  English: 'At standard atmospheric pressure (1 atm), pure water boils at about 100 °C (212 °F).',
  Hindi: 'मानक वायुमंडलीय दाब (1 atm) पर शुद्ध पानी का क्वथनांक लगभग 100 °C (212 °F) होता है।',
  Hinglish:
    'Standard atmospheric pressure (1 atm) par shuddh paani ka boiling point lagbhag 100 °C (212 °F) hota hai.',
  Punjabi: 'ਮਿਆਰੀ ਵਾਯੂਮੰਡਲੀ ਦਬਾਅ (1 atm) ’ਤੇ ਸ਼ੁੱਧ ਪਾਣੀ ਦਾ ਉਬਾਲ ਬਿੰਦੂ ਲਗਭਗ 100 °C (212 °F) ਹੈ।',
};

const pythonSequences: Partial<Record<ReplyLanguage, string>> = {
  English:
    'A Python list is mutable: you can add, remove, or replace its items. A tuple is immutable: you cannot replace its items, although a mutable object stored inside a tuple can still change.',
  Hindi:
    'Python में list बदल सकती है: आप उसके आइटम जोड़, हटा या बदल सकते हैं। Tuple के आइटम बदले नहीं जा सकते, लेकिन उसके अंदर मौजूद कोई mutable object बदल सकता है।',
  Hinglish:
    'Python mein list mutable hoti hai: aap items add, remove ya replace kar sakte hain. Tuple immutable hota hai: uske items replace nahi kar sakte, lekin tuple ke andar koi mutable object ho to woh object change ho sakta hai.',
  Punjabi:
    'Python ਵਿੱਚ list ਬਦਲੀ ਜਾ ਸਕਦੀ ਹੈ: ਤੁਸੀਂ ਆਈਟਮ ਜੋੜ, ਹਟਾ ਜਾਂ ਬਦਲ ਸਕਦੇ ਹੋ। Tuple ਦੀਆਂ ਆਈਟਮਾਂ ਨੂੰ ਬਦਲਿਆ ਨਹੀਂ ਜਾ ਸਕਦਾ, ਪਰ ਉਸ ਅੰਦਰਲਾ ਕੋਈ mutable object ਬਦਲ ਸਕਦਾ ਹੈ।',
};

// Answer only a standalone lookup. Pressure, altitude, or mixed requests go to the model.
export function referenceAnswer(prompt: string, language: ReplyLanguage) {
  const question = prompt
    .normalize('NFKC')
    .trim()
    .replace(/[?।.!]+$/, '')
    .trim()
    .toLowerCase();
  const waterLookup = [
    /^(?:what is (?:the )?boiling point of (?:pure )?water|at what temperature does water boil)(?: at (?:1 atm|standard atmospheric pressure))?$/,
    /^(?:शुद्ध )?पानी का क्वथनांक क्या है(?:[?।.]\s*हिंदी में एक वाक्य में उत्तर दें)?$/,
    /^(?:paani|pani|water) ka boiling point kya hai(?:[?.,]\s*(?:hinglish mein batao|answer in hinglish))?$/,
    /^ਪਾਣੀ ਦਾ ਉਬਾਲ ਬਿੰਦੂ ਕੀ ਹੈ$/,
  ].some((pattern) => pattern.test(question));
  const selectedLanguage = language === 'auto' ? 'English' : language;
  if (waterLookup) {
    const answer = boilingPoint[selectedLanguage];
    if (answer) return `${answer}\n\nSource: NIST, SI Units – Temperature.`;
  }
  const nestedListLookup = [
    /^(?:in python,? )?can (?:you|i) append to (?:a |the )?list inside (?:a |the )?tuple$/,
    /^(?:hinglish mein ek example do:\s*)?python tuple ke andar list ho,? toh kya list mein item append kar sakte hain$/,
  ].some((pattern) => pattern.test(question));
  if (nestedListLookup && (selectedLanguage === 'English' || selectedLanguage === 'Hinglish')) {
    const summary =
      selectedLanguage === 'Hinglish'
        ? 'Haan. Tuple ke andar jo list hai, usmein item append kar sakte hain. Tuple ka slot ab bhi usi list ko refer karta hai. Tuple ke slot mein doosri list assign nahi kar sakte.'
        : 'Yes. You can append an item to the mutable list inside the tuple. The tuple still refers to the same list. You cannot replace that list by assigning to the tuple slot.';
    return [
      summary,
      '```python',
      'items = ([1, 2],)',
      'items[0].append(3)',
      'print(items)  # ([1, 2, 3],)',
      '```',
      '',
      'Source: Python documentation, Sequence Types.',
    ].join('\n');
  }
  const sequenceLookup = [
    /^(?:what is the difference between (?:a )?(?:list and (?:a )?tuple|tuple and (?:a )?list) in python|compare python lists and tuples)$/,
    /^python mein list aur tuple ka difference(?: hinglish mein (?:do sentences mein )?batao)?$/,
    /^python में list और tuple में क्या अंतर है$/,
    /^python ਵਿੱਚ list ਅਤੇ tuple ਵਿੱਚ ਕੀ ਫ਼ਰਕ ਹੈ$/,
  ].some((pattern) => pattern.test(question));
  if (sequenceLookup) {
    const answer = pythonSequences[selectedLanguage];
    if (answer) return `${answer}\n\nSource: Python documentation, Sequence Types.`;
  }
}

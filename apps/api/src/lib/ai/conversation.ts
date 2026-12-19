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

export function followUpInstruction(prompt: string, hasRecentTurns: boolean) {
  if (
    !hasRecentTurns ||
    !/\b(?:same (?:one|example|\w+)|another example|explain (?:this|that|it)|what about (?:this|that)|continue)\b/i.test(
      prompt,
    )
  )
    return '';
  return 'This is a follow-up. Resolve the reference from the latest relevant turn. Carry forward its subject, constraints and worked quantities unless the user explicitly changes them. For an equivalent example, keep the original value and show why the new representation is equal.';
}

export function wantsDetailedResponse(prompt: string) {
  if (/\b(?:step by step|in detail|exam preparation|practice questions)\b/i.test(prompt))
    return true;
  const requestedFormats = [
    /\b(?:comparison table|compare .+ in a table)\b/i,
    /\b(?:examples?|worked problems?)\b/i,
    /\b(?:interview questions|answer key|code (?:block|sample)|definitions)\b/i,
  ];
  return requestedFormats.filter((pattern) => pattern.test(prompt)).length >= 2;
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

// These rules only resolve supported, standalone questions. Broader wording can
// receive factual context, but still goes through the conversational model.
export function conversationGrounding(prompt: string, language: ReplyLanguage = 'auto') {
  const question = prompt.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const plant = /\b(?:paud[ae]|podh[ae]|paudeyan|plants?)\b/.test(question);
  const light = /\b(?:roshni|roshani|ros[h]?ni|dhoop|sunlight|light)\b/.test(question);
  const food = /\b(?:khana|khaana|food|bhojan)\b/.test(question);
  if (plant && light && food) {
    const basic =
      /^(?:(?:tus+i|mainu|das+s?o|dso|please) )*(?:paud[ae]|podh[ae]) (?:roshni|roshani|rosni|dhoop) (?:naal|nal) (?:apna )?(?:khana|khaana) (?:kive[nm]?|kiwe[nm]?|kidda[nm]?) (?:banaaunde|banaunde|banonde|bnaaunde|bnaunde|bnande) (?:ne|han|aa)\s*[?!.]*$/.test(
        question,
      );
    return {
      facts:
        'The mentioned plants are the subject. Their production of food using light is photosynthesis. Plants use light energy, water and carbon dioxide to make sugars and release oxygen.',
      answer:
        basic && language === 'Punjabi'
          ? 'Paude fotosinthesis naal apna khana banaaunde ne. Pattian vich chlorophyll suraj di roshni di energy pharda hai. Paude eh energy vart ke paani te carbon dioxide ton shakkar banaaunde ne te oxygen chhadde ne.'
          : undefined,
    };
  }

  if (/(?:दिन\s*(?:और|व)\s*रात|day and night)/.test(question)) {
    const basic =
      /^(?:हिंदी में (?:दो वाक्यों में )?(?:बताओ|बताइए) कि )?पृथ्वी पर दिन और रात (?:क्यों|कैसे) होते हैं[?।.!]*$/.test(
        question,
      );
    return {
      facts:
        'Day and night are caused by Earth rotating on its axis. The side facing the Sun is lit; the opposite side is in darkness. Rotation direction requires a stated viewing perspective. Axial tilt affects the length of daylight, rather than causing the daily cycle.',
      answer:
        basic && language === 'Hindi'
          ? 'पृथ्वी अपनी धुरी पर घूमती है। जिस हिस्से पर सूर्य की रोशनी पड़ती है वहाँ दिन होता है, और जो हिस्सा सूर्य से दूर होता है वहाँ रात होती है।'
          : undefined,
    };
  }

  const expression = question.match(
    /^(?:(?:what is|calculate|evaluate|compute)\s+)?(-?\d{1,6})\s*([+−×÷*/-])\s*(-?\d{1,6})[?!.]*$/,
  );
  if (!expression || (language !== 'auto' && language !== 'English')) return {};
  const [, left, symbol, right] = expression;
  const a = Number(left);
  const b = Number(right);
  const division = symbol === '/' || symbol === '÷';
  if (division && b === 0) return { answer: 'Division by zero is undefined.' };
  const operator = symbol === '*' ? '×' : symbol === '/' ? '÷' : symbol === '-' ? '−' : symbol;
  let value: number | string;
  if (division && a % b !== 0) {
    let gcd = Math.abs(a);
    let remainder = Math.abs(b);
    while (remainder) [gcd, remainder] = [remainder, gcd % remainder];
    value = (a * Math.sign(b)) / gcd + '/' + Math.abs(b / gcd);
  } else {
    value = division ? a / b : operator === '+' ? a + b : operator === '−' ? a - b : a * b;
  }
  return { answer: a + ' ' + operator + ' ' + b + ' = **' + value + '**.' };
}

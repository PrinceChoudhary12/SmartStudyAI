import { describe, expect, it } from 'vitest';
import {
  boundedHistory,
  languageInstruction,
  referenceAnswer,
  resolveReplyLanguage,
} from './conversation.js';

describe('conversation language, verified references, and history', () => {
  it.each([
    ['पानी का क्वथनांक क्या है?', 'Hindi'],
    ['ਪੰਜਾਬੀ ਵਿੱਚ ਇਸ ਬਾਰੇ ਦੱਸੋ', 'Punjabi'],
    ['Python mein list aur tuple ka difference Hinglish mein batao', 'Hinglish'],
    ['Mujhe ye kaise samjhao, kya karna hai?', 'Hinglish'],
    ['पानी का तापमान क्या है? Answer in English.', 'English'],
    ['Tell me about a Hinglish dictionary', 'auto'],
    ['Tussi mainu eh kiven daso?', 'Punjabi'],
    ['Mujhe btao ye kaese karna hai', 'Hinglish'],
  ])('uses language cues from %s', (prompt, language) => {
    expect(resolveReplyLanguage(prompt)).toBe(language);
  });

  it('keeps detected Roman Punjabi in Latin script and gives native-script prompts Gurmukhi', () => {
    expect(languageInstruction('Punjabi', 'Tussi mainu kiven daso?')).toContain(
      'using Latin letters',
    );
    expect(languageInstruction('Punjabi', 'ਤੁਸੀਂ ਮੈਨੂੰ ਦੱਸ ਸਕਦੇ ਹੋ?')).toContain('in Gurmukhi');
  });

  it('prefers an explicit response preference and keeps the reference scope narrow', () => {
    expect(resolveReplyLanguage('पानी कैसा है?', 'Punjabi')).toBe('Punjabi');
    expect(
      referenceAnswer('पानी का क्वथनांक क्या है? हिंदी में एक वाक्य में उत्तर दें।', 'Hindi'),
    ).toMatch(/100 °C/);
    expect(referenceAnswer('ਪਾਣੀ ਦਾ ਉਬਾਲ ਬਿੰਦੂ ਕੀ ਹੈ?', 'Punjabi')).toMatch(/ਦਬਾਅ.*100 °C/);
    expect(
      referenceAnswer(
        'Python mein list aur tuple ka difference Hinglish mein do sentences mein batao.',
        'Hinglish',
      ),
    ).toContain('Tuple immutable hota hai');
    expect(referenceAnswer('Can you append to a list inside a tuple?', 'English')).toMatch(
      /^Yes\..*mutable list/,
    );
    expect(
      referenceAnswer(
        'Hinglish mein ek example do: Python tuple ke andar list ho, toh kya list mein item append kar sakte hain?',
        'Hinglish',
      ),
    ).toMatch(/^Haan\./);
    expect(
      referenceAnswer('Can you append to a list inside a tuple using a C extension?', 'English'),
    ).toBeUndefined();
    expect(
      referenceAnswer('What is the boiling point of water at high altitude?', 'English'),
    ).toBeUndefined();
    expect(
      referenceAnswer('What is the boiling point of water? Also predict the weather.', 'English'),
    ).toBeUndefined();
  });

  it('retains chronological paired context within the UTF-8 budget', () => {
    const pair = [
      { role: 'assistant', text: 'ਅ'.repeat(1250) },
      { role: 'user', text: '😀'.repeat(900) },
    ] as const;
    const kept = boundedHistory(Array.from({ length: 6 }, () => [...pair]).flat());
    expect(kept.map(({ role }) => role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(
      new TextEncoder().encode(kept.map((item) => item.content).join('')).length,
    ).toBeLessThanOrEqual(4800);
    expect(kept[0].content).not.toContain('�');
    const hosted = boundedHistory([...pair, ...pair], 800);
    expect(hosted.map(({ role }) => role)).toEqual(['user', 'assistant']);
    expect(Buffer.byteLength(hosted.map(({ content }) => content).join('\n'))).toBeLessThan(800);
  });
});

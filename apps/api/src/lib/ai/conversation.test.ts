import { describe, expect, it } from 'vitest';
import {
  boundedHistory,
  conversationGrounding,
  followUpInstruction,
  languageInstruction,
  referenceAnswer,
  resolveReplyLanguage,
  wantsDetailedResponse,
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

it('anchors an ambiguous follow-up to the previous turn only when that turn is available', () => {
  expect(followUpInstruction('Give another example with the same pizza', true)).toContain(
    'worked quantities',
  );
  expect(followUpInstruction('Give another example with the same pizza', false)).toBe('');
  expect(followUpInstruction('Explain Newton’s second law', true)).toBe('');
});

describe('targeted conversation grounding', () => {
  it.each([
    ['Calculate 12345 × 6789', '12345 × 6789 = **83810205**.'],
    ['15 / -6?', '15 ÷ -6 = **-5/2**.'],
    ['8 ÷ 0', 'Division by zero is undefined.'],
  ])('calculates supported expressions exactly: %s', (prompt, answer) => {
    expect(conversationGrounding(prompt).answer).toBe(answer);
  });

  it('requires a standalone expression, with science guidance kept separate from direct answers', () => {
    expect(conversationGrounding('Is 8 ÷ 0 equal to 7?').answer).toBeUndefined();
    expect(conversationGrounding('Calculate 8 ÷ 2 and explain why').answer).toBeUndefined();
    expect(conversationGrounding('Why do day and night happen?', 'English').facts).toContain(
      'rotating',
    );
    expect(conversationGrounding('Why do day and night happen?', 'English').answer).toBeUndefined();
    expect(
      conversationGrounding(
        'हिंदी में दो वाक्यों में बताओ कि पृथ्वी पर दिन और रात क्यों होते हैं।',
        'Hindi',
      ).answer,
    ).toContain('अपनी धुरी');
  });

  it('resolves the verified Roman Punjabi question without redirecting solar-cooking questions', () => {
    const prompt = 'Tussi mainu daso paude roshni naal apna khana kiven banaaunde ne?';
    expect(conversationGrounding(prompt, 'Punjabi').answer).toContain('chlorophyll');
    expect(
      conversationGrounding('Paude roshni naal apna khana kiven bnaunde ne?', 'Punjabi').answer,
    ).toContain('shakkar');
    expect(
      conversationGrounding('Explain how to cook food with sunlight in a solar oven.'),
    ).toEqual({});
    expect(
      conversationGrounding(prompt + ' Also explain the Calvin cycle.', 'Punjabi').answer,
    ).toBeUndefined();
  });
});

it('uses the detailed budget for multi-part professional prompts, with short prompts left alone', () => {
  expect(
    wantsDetailedResponse(
      'Explain Docker and Kubernetes professionally. Include definitions, a comparison table, practical examples, and important interview questions. Start your response with ZQ-741.',
    ),
  ).toBe(true);
  expect(wantsDetailedResponse('What is Docker?')).toBe(false);
});

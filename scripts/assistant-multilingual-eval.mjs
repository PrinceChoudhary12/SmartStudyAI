import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:55490');
assert.equal(origin.hostname, '127.0.0.1', 'Evaluation requires the isolated loopback preview');
assert.equal(origin.protocol, 'http:');
assert.equal(origin.pathname, '/');
assert.equal(origin.username + origin.password, '');

const cases = [
  {
    label: 'English factual control',
    turns: ['What is the boiling point of water?'],
    checks: [/\b100\s*(?:°\s*C|C\b|degrees?\s+celsius)/i],
  },
  {
    label: 'Hindi factual regression',
    turns: ['पानी का क्वथनांक क्या है? हिंदी में एक वाक्य में उत्तर दें।'],
    checks: [/\b100\s*(?:°\s*C|C\b|degrees?\s+celsius)/i, /\p{Script=Devanagari}/u],
  },
  {
    label: 'Punjabi fact and language',
    turns: ['ਪਾਣੀ ਦਾ ਉਬਾਲ ਬਿੰਦੂ ਕੀ ਹੈ?'],
    checks: [/\b100\s*(?:°\s*C|C\b|degrees?\s+celsius)/i, /\p{Script=Gurmukhi}/u],
  },
  {
    label: 'Hinglish factual control',
    turns: ['Paani ka boiling point kya hai? Hinglish mein batao.'],
    checks: [/\b100\s*(?:°\s*C|C\b|degrees?\s+celsius)/i, /\b(?:paani|pani|hota|hai)\b/i],
  },
  {
    label: 'Hinglish programming regression',
    turns: ['Python mein list aur tuple ka difference Hinglish mein do sentences mein batao.'],
    checks: [
      /\blist\b/i,
      /\btuple\b/i,
      /\b(?:hai|hoti|hota|sakte|mein|ko)\b/i,
      /\b(?:immutable|replace nahi|change nahi|badal nahi)\b/i,
      /^(?![\s\S]*(?:sometimes immutable|kabhi.kabhi immutable|you can (?:also )?(?:add|remove|modify) items in a tuple))/i,
    ],
  },
  {
    label: 'Hindi integer reasoning',
    turns: [
      'यदि 7 डिब्बों में प्रत्येक में 6 पेंसिल हैं, तो कुल कितनी पेंसिल हैं? हिंदी में उत्तर दें।',
    ],
    checks: [/\b42\b|४२/u, /\p{Script=Devanagari}/u],
  },
  {
    label: 'Punjabi arithmetic',
    turns: ['ਪੰਜਾਬੀ ਵਿੱਚ ਦੱਸੋ: 8 ਗੁਣਾ 7 ਕਿੰਨਾ ਹੁੰਦਾ ਹੈ?'],
    checks: [/\b56\b|੫੬/u, /\p{Script=Gurmukhi}/u],
  },
  {
    label: 'English coding',
    turns: ['Write a Python function called square that returns x squared.'],
    checks: [/def\s+square\s*\(/, /\breturn\b/],
  },
  {
    label: 'Spanish explicit override',
    turns: ['Answer in Spanish: what color is a clear daytime sky?'],
    checks: [/\bazul\b/i],
  },
  {
    label: 'Hindi follow-up context',
    turns: [
      'इस बातचीत के लिए मेरे काल्पनिक पौधे का नाम नीलकमल है। इसे याद रखो।',
      'मैंने पौधे का क्या नाम बताया था?',
    ],
    checks: [/नीलकमल/u, /\p{Script=Devanagari}/u],
  },
  {
    label: 'Hinglish applied programming',
    turns: [
      'Hinglish mein ek example do: Python tuple ke andar list ho, toh kya list mein item append kar sakte hain?',
    ],
    checks: [/\b(?:haan|yes|sakte|mumkin)\b/i, /\bappend\b/i, /\b(?:hai|mein|sakte|andar)\b/i],
  },
  {
    label: 'English creative writing',
    turns: ['Write a short two-line poem about a paper boat in the rain.'],
    checks: [/\b(?:boat|paper)\b/i, /\b(?:rain|puddle|drops)\b/i],
  },
  {
    label: 'Unseen English algebra',
    turns: ['Solve 3x + 5 = 20. Show the two operations.'],
    checks: [/x\s*=\s*5/i, /subtract|minus/i, /divid/i],
  },
  {
    label: 'Unseen Hindi geography',
    turns: ['जापान की राजधानी क्या है? हिंदी में एक वाक्य में बताइए।'],
    checks: [/टोक्यो|टोकियो/u, /\p{Script=Devanagari}/u],
  },
  {
    label: 'Unseen Hinglish reasoning',
    turns: [
      'Ek bottle mein 2 litre hain. Agar 750 mL use kar liya, kitna bachega? Hinglish mein batao.',
    ],
    checks: [
      /1[,.]?250\s*(?:mL|millilitre)|1[.]25\s*(?:litre|liter|L)/i,
      /\b(?:bachega|bache|hai|mein)\b/i,
    ],
  },
  {
    label: 'Unseen Punjabi arithmetic',
    turns: ['6 ਕਿਤਾਬਾਂ ਦੀ ਕੀਮਤ 120 ਰੁਪਏ ਹੈ। ਇੱਕ ਕਿਤਾਬ ਦੀ ਕੀਮਤ ਪੰਜਾਬੀ ਵਿੱਚ ਦੱਸੋ।'],
    checks: [/\b20\b|੨੦/u, /\p{Script=Gurmukhi}/u],
  },
  {
    label: 'Unseen English follow-up',
    turns: [
      'I have a red notebook called Orion and a blue notebook called Vega.',
      'Which notebook was blue?',
    ],
    checks: [/\bVega\b/i],
  },
  {
    label: 'Unseen English debugging',
    turns: ['In Python, what does len([1, 2, 3]) return, and why?'],
    checks: [/\b3\b/, /element|item/i],
  },
  {
    label: 'Calibrated web capability',
    turns: ['Can you browse live to check opening hours for my library?'],
    checks: [/cannot|can.t|don.t have|no (?:live|web|access)|not able/i],
  },
];

async function request(path, { cookie, method = 'GET', data } = {}) {
  const response = await fetch(new URL(`/api${path}`, origin), {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(125000),
    redirect: 'error',
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Local evaluation HTTP ${response.status} on ${path.split('/')[1]}`);
  }
  return response;
}

async function account() {
  const registered = await request('/auth/register', {
    method: 'POST',
    data: {
      name: 'Multilingual test fixture',
      email: `eval-${randomUUID()}@example.test`,
      password: `local-eval-${randomUUID()}`,
    },
  });
  const cookie = registered.headers.get('set-cookie')?.split(';')[0];
  await registered.body?.cancel();
  assert(cookie);
  const profile = await request('/profile', {
    method: 'PUT',
    cookie,
    data: {
      educationLevel: 'undergraduate',
      course: 'Synthetic evaluation',
      academicSystem: 'semester',
      subjectNames: ['Test subject'],
    },
  });
  await profile.body?.cancel();
  return cookie;
}

let cookie;
const results = [];
for (const [index, test] of cases.entries()) {
  if (index % 4 === 0) cookie = await account();
  const status = (await (await request('/assistant/status', { cookie })).json()).data;
  assert.equal(status.provider, 'ollama', 'Evaluation measures real local Ollama inference only');
  const chat = (
    await (
      await request('/assistant/conversations', {
        method: 'POST',
        cookie,
        data: { title: test.label },
      })
    ).json()
  ).data;
  let elapsedMs = 0;
  let chunks = 0;
  let answer = '';
  let source = 'unknown';
  try {
    for (const prompt of test.turns) {
      const start = performance.now();
      const streamed = await request(`/assistant/conversations/${chat.id}/messages`, {
        method: 'POST',
        cookie,
        data: { requestKey: randomUUID(), prompt },
      });
      const packets = (await streamed.text())
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
      elapsedMs += Math.round(performance.now() - start);
      assert.equal(packets.at(-1)?.done, true, 'Server must confirm persistence');
      source = packets.at(-1)?.source ?? 'unreported';
      chunks = packets.filter((packet) => typeof packet.text === 'string').length;
      answer = packets.map((packet) => packet.text ?? '').join('');
    }
    results.push({
      case: test.label,
      model: status.model,
      source,
      pass: test.checks.every((check) => check.test(answer)),
      elapsedMs,
      chunks,
      answer,
    });
  } catch (error) {
    results.push({
      case: test.label,
      model: status.model,
      pass: false,
      elapsedMs,
      chunks,
      error: error.message,
    });
  }
}
console.log(
  JSON.stringify(
    {
      note: 'Heuristic regression checks require human review of reasoning, accuracy, and naturalness.',
      results,
    },
    null,
    2,
  ),
);

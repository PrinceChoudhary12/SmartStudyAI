import { createElement, type ReactNode } from 'react';
import katex from 'katex';

const namespace = 'http://www.w3.org/1998/Math/MathML';
const elements = new Set([
  'math',
  'semantics',
  'mrow',
  'mi',
  'mn',
  'mo',
  'mtext',
  'mspace',
  'mfrac',
  'msqrt',
  'mroot',
  'msub',
  'msup',
  'msubsup',
  'mover',
  'munder',
  'munderover',
  'mtable',
  'mtr',
  'mtd',
  'mstyle',
  'mphantom',
  'mpadded',
  'menclose',
  'mmultiscripts',
  'mprescripts',
  'none',
]);
const attributes = [
  'display',
  'mathvariant',
  'stretchy',
  'fence',
  'separator',
  'accent',
  'accentunder',
  'linethickness',
  'columnalign',
  'rowalign',
  'columnspacing',
  'rowspacing',
  'width',
  'height',
  'depth',
  'notation',
];

function toReact(node: ChildNode, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (
    !(node instanceof Element) ||
    node.namespaceURI !== namespace ||
    !elements.has(node.localName)
  )
    return null;
  const properties: Record<string, string | number> = { key };
  for (const attribute of attributes) {
    const value = node.getAttribute(attribute);
    if (value !== null) properties[attribute] = value;
  }
  return createElement(node.localName, properties, ...Array.from(node.childNodes, toReact));
}

export default function ChatEquation({ tex, display = false }: { tex: string; display?: boolean }) {
  if (tex.length > 1000) return <code>{tex}</code>;
  try {
    const rendered = katex.renderToString(tex, {
      displayMode: display,
      output: 'mathml',
      trust: false,
      strict: 'error',
      throwOnError: true,
      maxExpand: 160,
      maxSize: 8,
    });
    const parsed = new DOMParser().parseFromString(rendered, 'application/xml');
    const math = parsed.getElementsByTagNameNS(namespace, 'math')[0];
    if (math)
      return (
        <span className={display ? 'chat-equation chat-equation-display' : 'chat-equation'}>
          {toReact(math, 0)}
        </span>
      );
  } catch {
    // Keep unsupported equations readable as text.
  }
  return <code>{tex}</code>;
}

// Dependency extraction from work items (structured links) and free text (descriptions, Confluence pages).

const KEY = '[A-Z][A-Z0-9]{1,9}-\\d+';
const PATTERNS = [
  { re: new RegExp(`(?:is\\s+)?blocked\\s+by\\s+(${KEY})`, 'gi'), dir: 'in', type: 'blocks' },
  { re: new RegExp(`(?:depends?\\s+on|waiting\\s+(?:for|on)|requires?)\\s+(${KEY})`, 'gi'), dir: 'in', type: 'depends_on' },
  { re: new RegExp(`\\bblocks?\\s+(${KEY})`, 'gi'), dir: 'out', type: 'blocks' },
  { re: new RegExp(`(?:relates?\\s+to|see\\s+also)\\s+(${KEY})`, 'gi'), dir: 'out', type: 'relates' },
];

/** Jira REST issuelink type name -> normalised edge. `inward`/`outward` describe the *other* issue. */
export function edgeFromJiraLink(thisKey, link) {
  const name = String(link?.type?.name || '').toLowerCase();
  const other = link.outwardIssue?.key || link.inwardIssue?.key;
  if (!other) return null;
  const otherIsOutward = Boolean(link.outwardIssue);
  if (name === 'blocks') {
    // outwardIssue: thisKey blocks other ; inwardIssue: other blocks thisKey
    return otherIsOutward ? { from: thisKey, to: other, type: 'blocks' } : { from: other, to: thisKey, type: 'blocks' };
  }
  if (name === 'dependency' || name === 'depends') {
    return otherIsOutward ? { from: other, to: thisKey, type: 'depends_on' } : { from: thisKey, to: other, type: 'depends_on' };
  }
  return { from: thisKey, to: other, type: 'relates' };
}

export function extractFromText(sourceKey, text = '') {
  const found = [];
  for (const p of PATTERNS) {
    p.re.lastIndex = 0;
    let m;
    while ((m = p.re.exec(text))) {
      const other = m[1].toUpperCase();
      if (other === sourceKey) continue;
      found.push(p.dir === 'in' ? { from: other, to: sourceKey, type: p.type } : { from: sourceKey, to: other, type: p.type });
    }
  }
  return found;
}

export function dedupe(edges) {
  const m = new Map();
  for (const e of edges) m.set(`${e.from}>${e.to}>${e.type}`, e);
  return [...m.values()];
}

export function extractDependencies({ key, links = [], text = '', mentions = [] }) {
  const edges = [];
  for (const l of links) {
    const e = edgeFromJiraLink(key, l);
    if (e) edges.push({ ...e, source: 'jira-link' });
  }
  for (const e of extractFromText(key, text)) edges.push({ ...e, source: 'text' });
  for (const k of mentions) if (k !== key) edges.push({ from: k, to: key, type: 'documents', source: 'confluence' });
  return dedupe(edges);
}

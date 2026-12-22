import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, DynamicTable, Heading, Inline, Lozenge, SectionMessage, Stack, Text, Textfield } from '@forge/react';
import { invoke } from '@forge/bridge';

const appearance = (level) => ({ CRITICAL: 'removed', HIGH: 'moved', MEDIUM: 'inprogress', LOW: 'success' }[level] || 'default');

const App = () => {
  const [ov, setOv] = useState(null);
  const [key, setKey] = useState('');
  const [result, setResult] = useState(null);
  const [plan, setPlan] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => invoke('overview').then(setOv).catch((e) => setMsg({ t: 'error', m: e.message }));
  useEffect(() => { load(); }, []);

  const run = async (fn) => { setBusy(true); setMsg(null); try { await fn(); } catch (e) { setMsg({ t: 'error', m: String(e.message || e) }); } setBusy(false); };
  const analyze = (k) => run(async () => { setResult(await invoke('impact', { issueKey: k })); setPlan((await invoke('plan', { issueKey: k })).plan); });

  return (
    <Stack space="space.200">
      <Heading size="large">ContextGuard</Heading>
      <Text>Weighted dependency-graph risk across Jira and Confluence. Events flow through a dedicated async queue into Forge Storage.</Text>
      {msg && <SectionMessage appearance={msg.t}><Text>{msg.m}</Text></SectionMessage>}

      <Inline space="space.100">
        <Textfield placeholder="Work item key, e.g. PAY-101" value={key} onChange={(e) => setKey(e.target.value)} />
        <Button appearance="primary" isDisabled={busy || !key} onClick={() => analyze(key.trim().toUpperCase())}>Analyze impact</Button>
        <Button isDisabled={busy} onClick={() => run(async () => { const r = await invoke('loadDemo'); setMsg({ t: 'success', m: `Loaded ${r.nodes} demo items` }); await load(); })}>Load demo data</Button>
        <Button isDisabled={busy} onClick={() => run(async () => { const p = key.split('-')[0] || 'PAY'; const r = await invoke('syncProject', { project: p }); setMsg({ t: 'success', m: `Queued ${r.queued} items from ${p}` }); })}>Sync project</Button>
      </Inline>

      {ov && <Text>{ov.nodeCount} nodes · {ov.edgeCount} edges{ov.lastIngest ? ` · last ingest ${ov.lastIngest.at}` : ''}</Text>}

      {ov?.cascades?.length > 0 && (
        <SectionMessage appearance="warning" title="Cascading blockages">
          {ov.cascades.map((c) => <Text key={c.root}>{c.root} blocks {c.blockedCount} item(s): {c.chain.join(' → ')}</Text>)}
        </SectionMessage>
      )}
      {ov?.cycles?.length > 0 && <SectionMessage appearance="error" title="Dependency cycle"><Text>{ov.cycles[0].join(' → ')}</Text></SectionMessage>}

      <Heading size="medium">Top risk hotspots</Heading>
      <DynamicTable
        head={{ cells: [{ key: 'id', content: 'Item' }, { key: 't', content: 'Title' }, { key: 's', content: 'Risk' }, { key: 'n', content: 'Exposed' }, { key: 'a', content: '' }] }}
        rows={(ov?.hotspots || []).map((h) => ({
          key: h.id,
          cells: [
            { key: 'id', content: h.id }, { key: 't', content: h.title },
            { key: 's', content: <Lozenge appearance={appearance(h.level)}>{`${h.level} ${h.score}`}</Lozenge> },
            { key: 'n', content: String(h.impactedCount) },
            { key: 'a', content: <Button onClick={() => { setKey(h.id); analyze(h.id); }}>Open</Button> },
          ],
        }))}
        emptyView="No data yet — click “Load demo data” or “Sync project”."
      />

      {result && (
        <Box>
          <Heading size="medium">{result.analysis.source.id}: {result.summary}</Heading>
          <Heading size="small">Critical paths</Heading>
          {result.analysis.criticalPaths.map((p, i) => <Text key={i}>{p.nodes.join(' → ')} (signal {p.signal})</Text>)}
          <Heading size="small">Most exposed</Heading>
          {result.analysis.impacted.slice(0, 5).map((i) => <Text key={i.id}>{i.id} — {i.title}: {i.score}/100</Text>)}
        </Box>
      )}
      {plan && (
        <Box>
          <Heading size="medium">Mitigation plan</Heading>
          {plan.steps.map((s, i) => <Text key={i}>[{s.priority}] {s.action} — {s.why}</Text>)}
        </Box>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);

// Teamwork Graph enrichment (Forge `requestTeamworkGraph`, Preview). Used when a saved Cypher query key is configured
// (env CG_TWG_QUERY_KEY) to pull extra work-item relations; otherwise returns [] so the app still works from Jira links.
import api from '@forge/api';

const QUERY = `query cg_related($queryKey: String!, $queryParams: CypherRequestParams) {
  customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 50) {
    edges { node { columns { key value { __typename ... on CypherQueryResultListNode { nodes { id data { __typename ... on JiraIssue { key } } } } } } } }
  }
}`;

export async function echo() {
  const r = await api.asUser().requestTeamworkGraph('query { echo(myString: "contextguard") }');
  return r.json();
}

/** Returns [{from,to,type:'relates',source:'teamwork-graph'}] for the given issue ARI. */
export async function relatedIssues(issueKey, issueAri) {
  const queryKey = process.env.CG_TWG_QUERY_KEY;
  if (!queryKey || !issueAri) return [];
  try {
    const r = await api.asUser().requestTeamworkGraph(QUERY, { queryKey, queryParams: { id: issueAri } }, null, null, undefined);
    const json = await r.json();
    const cols = json?.data?.customQuery?.edges?.flatMap((e) => e.node.columns) || [];
    const keys = cols.flatMap((c) => c.value?.nodes || []).map((n) => n.data?.key).filter((k) => k && k !== issueKey);
    return [...new Set(keys)].map((k) => ({ from: issueKey, to: k, type: 'relates', source: 'teamwork-graph' }));
  } catch (e) {
    console.warn('Teamwork Graph enrichment skipped:', e.message);
    return [];
  }
}

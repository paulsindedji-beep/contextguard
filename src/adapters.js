// Real Forge adapters (not imported by unit tests).
import api, { route } from '@forge/api';
import { createKvsStore } from './storage/store.js';

const FIELDS = 'summary,status,priority,duedate,assignee,issuelinks,description,issuetype,parent,updated';

export const jira = {
  async getIssue(key) {
    const r = await api.asApp().requestJira(route`/rest/api/3/issue/${key}?fields=${FIELDS}`);
    if (!r.ok) throw new Error(`Jira ${r.status} for ${key}`);
    const j = await r.json();
    return { ...j, ari: `ari:cloud:jira::issue/${j.id}` };
  },
  async searchKeys(jql, max = 100) {
    const r = await api.asApp().requestJira(route`/rest/api/3/search/jql?jql=${jql}&fields=summary&maxResults=${max}`);
    if (!r.ok) throw new Error(`Jira search ${r.status}`);
    return (await r.json()).issues.map((i) => i.key);
  },
};

export const confluence = {
  async getPage(id) {
    const r = await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${id}?body-format=storage`);
    if (!r.ok) throw new Error(`Confluence ${r.status} for page ${id}`);
    const j = await r.json();
    return { id, title: j.title, body: j.body?.storage?.value || '' };
  },
};

export const getStore = () => createKvsStore();

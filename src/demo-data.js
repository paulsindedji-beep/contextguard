// Realistic seed portfolio used by the in-app "Load demo data" button, the tests and the public web demo.
const d = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
export const DEMO_NODES = [
  { id: 'PAY-101', title: 'Migrate card vault to new PCI provider', status: 'Blocked', priority: 'Highest', dueDate: d(-2), assignee: 'ana' },
  { id: 'PAY-102', title: 'Tokenisation API v2', status: 'In Progress', priority: 'High', dueDate: d(6), assignee: 'ben' },
  { id: 'PAY-103', title: 'Checkout redesign', status: 'To Do', priority: 'High', dueDate: d(14), assignee: 'chloe' },
  { id: 'PAY-104', title: 'Recurring billing', status: 'To Do', priority: 'Medium', dueDate: d(21), assignee: null },
  { id: 'PAY-105', title: 'Mobile wallet launch', status: 'To Do', priority: 'Highest', dueDate: d(28), assignee: 'dan' },
  { id: 'PAY-106', title: 'Fraud rules engine', status: 'In Progress', priority: 'Medium', dueDate: d(10), assignee: 'eli' },
  { id: 'PAY-107', title: 'Partner onboarding docs', status: 'Done', priority: 'Low', dueDate: d(-5), assignee: 'fay' },
  { id: 'PAY-108', title: 'Q1 revenue report', status: 'To Do', priority: 'Medium', dueDate: d(40), assignee: 'gus' },
  { id: 'PAY-109', title: 'Data warehouse sync', status: 'To Do', priority: 'Low', dueDate: d(35), assignee: 'hal' },
  { id: 'page:900', title: 'Wallet launch runbook (Confluence)', status: 'Current', priority: 'Low', assignee: 'n/a' },
];
export const DEMO_EDGES = [
  { from: 'PAY-101', to: 'PAY-102', type: 'blocks' },
  { from: 'PAY-102', to: 'PAY-103', type: 'blocks' },
  { from: 'PAY-102', to: 'PAY-104', type: 'depends_on' },
  { from: 'PAY-103', to: 'PAY-105', type: 'blocks' },
  { from: 'PAY-104', to: 'PAY-105', type: 'depends_on' },
  { from: 'PAY-106', to: 'PAY-103', type: 'depends_on' },
  { from: 'PAY-101', to: 'PAY-106', type: 'relates' },
  { from: 'PAY-104', to: 'PAY-108', type: 'blocks' },
  { from: 'PAY-108', to: 'PAY-109', type: 'relates' },
  { from: 'page:900', to: 'PAY-105', type: 'documents' },
];

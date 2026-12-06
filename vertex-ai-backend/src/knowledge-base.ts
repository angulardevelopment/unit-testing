import type { KnowledgeDoc } from './types.ts';

/**
 * Grounded internal company knowledge base for ACME Corp.
 * In production, replace with Vertex AI Search / Vector Search.
 */
export const KNOWLEDGE_BASE: KnowledgeDoc[] = [
  {
    id: 'POL-001',
    title: 'Remote & Hybrid Work Policy',
    category: 'HR',
    keywords: ['remote', 'hybrid', 'work from home', 'wfh', 'office', 'days'],
    content:
      'ACME Corp follows a hybrid schedule: employees work 3 days in-office (Tue–Thu) and up to 2 days remotely (Mon, Fri). Full-time remote work requires VP approval and HR registration.'
  },
  {
    id: 'POL-002',
    title: 'Home Office & Expense Reimbursement Policy',
    category: 'Finance',
    keywords: [
      'expense',
      'reimburse',
      'stipend',
      'home office',
      'desk',
      'chair',
      'monitor',
      'espresso',
      'coffee',
      'equipment',
      'hardware'
    ],
    content:
      'New employees receive a one-time $750 home office stipend for ergonomic equipment (desk, chair, monitor, keyboard). Luxury appliances, personal food/coffee machines, and non-work items are NOT eligible. Any expense over $500 requires pre-approval in Concur.'
  },
  {
    id: 'POL-003',
    title: 'Paid Time Off (PTO) & Sick Leave Policy',
    category: 'HR',
    keywords: ['pto', 'vacation', 'leave', 'sick', 'holiday', 'time off', 'days off'],
    content:
      'Full-time employees accrue 20 days of PTO per year (up to 5 days carry over) plus 10 paid sick days. Requests exceeding 5 consecutive business days require manager approval at least 2 weeks in advance.'
  },
  {
    id: 'POL-004',
    title: 'Data Security & AI Acceptable Use Policy',
    category: 'Security',
    keywords: ['security', 'pii', 'data', 'password', 'ssn', 'confidential', 'ai', 'gemini', 'secret', 'salary'],
    content:
      'Employees must never paste customer PII, SSNs, credentials, or confidential compensation data into unapproved AI tools. Approved Vertex AI endpoints enforce automatic PII redaction, zero data retention, and audit logging.'
  },
  {
    id: 'POL-005',
    title: 'IT Hardware Refresh & Support Policy',
    category: 'IT',
    keywords: ['laptop', 'macbook', 'hardware', 'refresh', 'it', 'support', 'ticket', 'vpn'],
    content:
      'Corporate laptops are refreshed every 3 years. For broken devices or VPN access issues, submit a Priority-2 ticket in ServiceNow; standard SLA is 4 business hours.'
  }
];

/**
 * Word-boundary keyword retriever simulating Vertex AI Search grounding.
 */
export function retrieveRelevantDocs(query: string, maxDocs = 3): KnowledgeDoc[] {
  const normalized = query.toLowerCase();
  const scored = KNOWLEDGE_BASE.map((doc) => {
    let score = 0;
    for (const kw of doc.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(`\\b${escaped}\\b`, 'i');
      if (rx.test(normalized)) {
        score += kw.includes(' ') ? 3 : 2;
      }
    }
    if (normalized.includes(doc.id.toLowerCase())) {
      score += 5;
    }
    return { doc, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxDocs);

  return scored.map((entry) => entry.doc);
}

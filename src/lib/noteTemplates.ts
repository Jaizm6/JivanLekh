import {
  clearStorageFailure,
  reportStorageFailure,
  writeLocalStorageVerified,
} from './storageErrors';

export interface NoteTemplateItem {
  id: string;
  name: string;
  category: 'Study' | 'Work' | 'Personal' | 'Custom';
  description: string;
  titleTemplate: string;
  content: string;
  tags: string[];
  isCustom?: boolean;
}

const CUSTOM_TEMPLATES_STORAGE_KEY = 'jivanlekh_custom_templates_v1';

export const BUILT_IN_NOTE_TEMPLATES: NoteTemplateItem[] = [
  {
    id: 'tpl_cornell_study',
    name: 'Cornell Study & Self-Test',
    category: 'Study',
    description: 'Cues, core lecture notes with highlights for Masking Tape, & summary',
    titleTemplate: 'Study Notes — {{date}}',
    tags: ['study', 'cornell'],
    content: `:::toc
:::

## 1. Key Cues & Questions
- What is the core principle behind ==spaced repetition==?
- How does ==active recall== strengthen synaptic pathways?

## 2. Detailed Notes
> [!TIP] Tip: Open the **•••** menu and toggle **Study Masking Tape** to quiz yourself on highlighted terms!

- **Core Definition**: ==Active recall== involves retrieving information from memory rather than passively re-reading.
- **Key Formula / Concept**: ==Ebbinghaus Forgetting Curve== shows memory decay over time without review.

:::mindmap
{"id":"root","text":"Topic Overview","color":"#059669","children":[{"id":"c1","text":"Core Concepts","color":"#2563eb","children":[{"id":"c1_1","text":"Active Recall","color":"#0d9488","children":[]}]},{"id":"c2","text":"Applications","color":"#d97706","children":[{"id":"c2_1","text":"Daily Review","color":"#9333ea","children":[]}]}]}
:::

## 3. Summary (In Your Own Words)
Write a 2-sentence takeaway summarizing today's session.`,
  },
  {
    id: 'tpl_meeting_notes',
    name: 'Compact Meeting Brief',
    category: 'Work',
    description: 'Agenda, decisions, and actionable checklist',
    titleTemplate: 'Meeting Brief — {{date}}',
    tags: ['meeting', 'work'],
    content: `**Date**: {{datetime}}
**Attendees**: @Team

### Agenda
1. Project milestones & blockers
2. Next sprint priorities

### Key Decisions
> [!TIP] Agreed to ship the compact Material 3 toolbar update first.

### Action Items
- [ ] Share updated specs with engineering
- [ ] Review QA checklist before release`,
  },
  {
    id: 'tpl_daily_journal',
    name: 'Daily Focus & Expense Log',
    category: 'Personal',
    description: 'Top 3 priorities, quick reflection, and daily expense tracker',
    titleTemplate: 'Daily Log — {{date}}',
    tags: ['daily', 'journal'],
    content: `### Top 3 Priorities Today
- [ ] Deep work block (90 mins)
- [ ] Exercise & hydration
- [ ] Zero inbox review

### Today's Expenses
:::expense ₹
- [ ] Morning coffee & breakfast - ₹180
- [ ] Metro / commute - ₹90
:::

### Evening Reflection
- **One win from today**: 
- **What to improve tomorrow**: `,
  },
  {
    id: 'tpl_project_spec',
    name: 'Architecture & Flowchart Spec',
    category: 'Work',
    description: 'Problem statement, Mermaid architecture flow, and implementation tasks',
    titleTemplate: 'Feature Spec — {{date}}',
    tags: ['spec', 'architecture'],
    content: `## Objective
Concise summary of the system feature and user impact.

## Flow Diagram
:::mermaid
graph LR
  A[User Action] --> B[Local State]
  B --> C[Encrypted Vault]
  B --> D[Cloud Sync]
:::

## Implementation Checklist
- [ ] Core data model & validation
- [ ] Minimalist responsive UI
- [ ] Verification & edge-case tests`,
  },
  {
    id: 'tpl_network_firewall_runbook',
    name: 'Network & Firewall Runbook (Packet Tracer Lab)',
    category: 'Work',
    description: 'NGFW firewall rules, switch VLAN trunks, AP SSIDs, live packet simulator & audit mind-map',
    titleTemplate: 'Network & Firewall Runbook — {{date}}',
    tags: ['network', 'firewall', 'vlan'],
    content: `## 1. Interactive Network & Firewall Topology Lab
> [!TIP] Unlock the topology below to add NGFW Firewalls, Core/Access Switches, Wi-Fi APs, inspect ACL & NAT policies, or run a hop-by-hop **Packet Simulator**!

:::network
:::

## 2. Firewall Change & Audit Mind Map
:::mindmap
:::

## 3. Maintenance & Cutover Checklist
- [ ] Backup existing running-config & NGFW policy snapshot
- [ ] Verify 802.1Q trunk native VLAN and allowed VLAN list on uplinks
- [ ] Test packet trace from Corp LAN (VLAN 10) to Internet & DMZ Web Server`,
  },
];

export function loadCustomNoteTemplates(): NoteTemplateItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is NoteTemplateItem =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

export function saveCustomNoteTemplate(input: {
  name: string;
  description?: string;
  titleTemplate: string;
  content: string;
  tags?: string[];
}): NoteTemplateItem {
  const existing = loadCustomNoteTemplates();
  const created: NoteTemplateItem = {
    id: `tpl_custom_${Date.now()}`,
    name: input.name.trim() || 'Custom Template',
    category: 'Custom',
    description: (input.description || 'Saved from note').trim(),
    titleTemplate: input.titleTemplate.trim() || input.name.trim() || 'Untitled Note',
    content: input.content,
    tags: input.tags ?? [],
    isCustom: true,
  };
  const next = [created, ...existing];
  try {
    const res = writeLocalStorageVerified(
      CUSTOM_TEMPLATES_STORAGE_KEY,
      JSON.stringify(next)
    );
    if (!res.ok) {
      reportStorageFailure(
        'Custom templates',
        res.error || 'Failed to save custom template.',
        { quotaExceeded: res.quotaExceeded }
      );
    } else {
      clearStorageFailure('Custom templates');
    }
  } catch (err) {
    reportStorageFailure(
      'Custom templates',
      err instanceof Error ? err.message : 'Failed to save custom template.'
    );
  }
  return created;
}

export function deleteCustomNoteTemplate(templateId: string): NoteTemplateItem[] {
  const next = loadCustomNoteTemplates().filter((t) => t.id !== templateId);
  try {
    const res = writeLocalStorageVerified(
      CUSTOM_TEMPLATES_STORAGE_KEY,
      JSON.stringify(next)
    );
    if (!res.ok) {
      reportStorageFailure(
        'Custom templates',
        res.error || 'Failed to delete custom template.',
        { quotaExceeded: res.quotaExceeded }
      );
    } else {
      clearStorageFailure('Custom templates');
    }
  } catch (err) {
    reportStorageFailure(
      'Custom templates',
      err instanceof Error ? err.message : 'Failed to delete custom template.'
    );
  }
  return next;
}

export function hydrateTemplateTokens(raw: string): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const dateTimeStr = now.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return raw
    .replace(/\{\{date\}\}/gi, dateStr)
    .replace(/\{\{datetime\}\}/gi, dateTimeStr);
}

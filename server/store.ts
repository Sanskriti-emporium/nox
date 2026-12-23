import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AgentMission,
  AgentProfile,
  ApprovalRequest,
  AuditIncident,
  AuditLogEntry,
  AuditRunReport,
  AutonomousCycleRun,
  BackupSnapshot,
  ConversationThread,
  CycleConfig,
  EpistemeStatus,
  GovernanceSettings,
  ImprovementProposal,
  MemoryCategory,
  MemoryItem,
  ModelUsageEntry,
  OracleEvent,
  OracleForecast,
  PermissionLevel,
  ProviderConfig,
  RepairJob,
  ResearchBrief,
  TaskItem,
} from '../src/types/machina.ts';

export interface MachinaDatabase {
  founderAuth: {
    salt?: string;
    hash?: string;
    claimedAt?: string;
  };
  settings: GovernanceSettings;
  providers: ProviderConfig[];
  agents: AgentProfile[];
  memories: MemoryItem[];
  conversations: ConversationThread[];
  missions: AgentMission[];
  tasks: TaskItem[];
  research: ResearchBrief[];
  approvals: ApprovalRequest[];
  auditLogs: AuditLogEntry[];
  modelUsage: ModelUsageEntry[];
  oracleEvents: OracleEvent[];
  oracleForecasts: OracleForecast[];
  auditIncidents: AuditIncident[];
  auditReports: AuditRunReport[];
  repairJobs: RepairJob[];
  improvementProposals: ImprovementProposal[];
  cycleRuns: AutonomousCycleRun[];
  cycleConfig: CycleConfig;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'machina_store.json');
const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function createDefaultDatabase(): MachinaDatabase {
  const ts = nowIso();
  return {
    founderAuth: {},
    settings: {
      emergencyStop: false,
      autoRequireApprovalFromLevel: 2,
      founderName: 'LA NOX',
      organization: 'ATLIERS',
      preferredModel: 'gemini-helium',
      fallbackModel: 'gemini-3.5-flash-lite',
      activeProvider: 'gemini_cloud',
      defaultProviderId: 'gemini_cloud',
      localEndpoint: process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434',
      localApiFormat: 'ollama',
      localConnectionMode: 'browser',
      localModel: 'qwen2.5:7b-instruct-q4_K_M',
      voiceLocale: 'en-IN',
      voiceRate: 1.0,
      voicePitch: 0.96,
      voiceAutoSpeak: false,
    },
    providers: [
      {
        id: 'gemini_cloud',
        name: 'Gemini Cloud Core',
        type: 'cloud',
        endpoint: 'Google GenAI Interactions API (Server-Side)',
        models: ['gemini-helium', 'gemini-3.5-flash-lite'],
        activeModel: 'gemini-helium',
        status: process.env.GEMINI_API_KEY ? 'healthy' : 'unconfigured',
        priority: 1,
        maxTimeoutMs: 45000,
        retries: 1,
        notes: 'Primary intelligence engine with Google Search grounding support.',
        lastCheckedAt: ts,
      },
      {
        id: 'ollama_local',
        name: 'Ollama / Local LLM Runtime',
        type: 'local',
        endpoint: process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434',
        models: [
          'qwen2.5:7b-instruct-q4_K_M',
          'llama3.2:3b-instruct',
          'deepseek-r1:7b',
          'mistral:7b-instruct-q4_K_M',
          'gemma2:2b',
        ],
        activeModel: 'qwen2.5:7b-instruct-q4_K_M',
        status: 'offline',
        priority: 2,
        maxTimeoutMs: 60000,
        retries: 0,
        apiFormat: 'ollama',
        runsOn: 'browser',
        notes: 'Optimized for Lenovo LOQ RTX 4050 (6 GB VRAM). Use Browser-Direct mode to connect from web preview to your laptop Ollama/LM Studio, or Server-Side Bridge when running MACHINA locally.',
      },
    ],
    agents: [
      {
        id: 'orchestrator',
        name: 'CEO / Orchestrator',
        role: 'Central Mission Commander',
        description: 'Decomposes founder directives, selects minimal specialist agents, delegates work, reviews outputs, and synthesizes executive briefings.',
        tools: ['mission_planner', 'agent_delegate', 'memory_read'],
        permissionCeiling: 2,
        contextBoundary: 'Full institutional summary + active mission state',
        ioContract: 'Directive string -> Agent plan JSON + consolidated synthesis',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'research',
        name: 'Research Agent',
        role: 'Evidence & Source Analyst',
        description: 'Conducts grounded web inquiries, extracts verifiable URLs, and flags uncertainty without fabricating citations.',
        tools: ['google_search', 'url_extract'],
        permissionCeiling: 0,
        contextBoundary: 'Research query + verified memory context',
        ioContract: 'Query -> Cited briefing + confidence assessment',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'planning',
        name: 'Planning Agent',
        role: 'Systems Architect & Strategist',
        description: 'Structures execution roadmaps, dependencies, measurable completion criteria, and milestone risks.',
        tools: ['roadmap_builder', 'risk_matrix'],
        permissionCeiling: 0,
        contextBoundary: 'Mission objective + constraints + hardware limits',
        ioContract: 'Goal -> Phased execution plan + dependencies',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'coding',
        name: 'Coding Agent',
        role: 'Principal Implementation Engineer',
        description: 'Designs modular TypeScript/Python architectures, reviews code paths, and proposes testable implementations.',
        tools: ['workspace_read', 'code_review'],
        permissionCeiling: 1,
        contextBoundary: 'Technical specs + sandboxed source excerpts',
        ioContract: 'Spec -> Implementation design + verification checklist',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'memory',
        name: 'Memory Agent',
        role: 'Epistemic Custodian',
        description: 'Distills episodic facts, flags contradictions, deduplicates records, and queues candidate memories for Founder verification.',
        tools: ['memory_search', 'conflict_check'],
        permissionCeiling: 1,
        contextBoundary: 'Session outputs + existing memory index',
        ioContract: 'Output text -> Candidate memory entries marked as assumption',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'data',
        name: 'Data Analyst',
        role: 'Quantitative Evaluator',
        description: 'Analyzes structured tables, JSON hardware profiles, resource budgets, and latency/token telemetry.',
        tools: ['validate_json', 'workspace_stats'],
        permissionCeiling: 0,
        contextBoundary: 'Structured datasets + usage telemetry',
        ioContract: 'Dataset -> Quantitative findings + anomalies',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'security',
        name: 'Security Agent',
        role: 'Governance & Threat Auditor',
        description: 'Evaluates operations against the 5-level permission matrix, checks for unsafe execution patterns, and recommends safeguards.',
        tools: ['permission_audit', 'hash_file'],
        permissionCeiling: 1,
        contextBoundary: 'Proposed actions + permission policies',
        ioContract: 'Action plan -> Threat assessment + required level',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'qa',
        name: 'Quality Assurance Agent',
        role: 'Verification Director',
        description: 'Checks outputs against measurable acceptance criteria, flags gaps, and rejects unverified completion claims.',
        tools: ['acceptance_check', 'docs_index'],
        permissionCeiling: 0,
        contextBoundary: 'Agent outputs + completion criteria',
        ioContract: 'Deliverable -> Pass/Gap evaluation + required fixes',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'execution',
        name: 'Execution Agent',
        role: 'Sandboxed Operations Runner',
        description: 'Executes allowlisted workspace inspections and prepares Level 2-4 gated actions for Founder approval.',
        tools: ['workspace_read', 'workspace_write', 'approval_queue'],
        permissionCeiling: 2,
        contextBoundary: 'Approved workspace targets only',
        ioContract: 'Approved task -> Execution record + checksum',
        status: 'idle',
        runsCompleted: 0,
      },
      {
        id: 'documentation',
        name: 'Documentation Agent',
        role: 'Institutional Archivist',
        description: 'Maintains technical specifications, changelogs, manuals, and founder acceptance reports.',
        tools: ['docs_index', 'workspace_read'],
        permissionCeiling: 1,
        contextBoundary: 'Verified project outcomes + doc vault',
        ioContract: 'Findings -> Structured markdown artifact',
        status: 'idle',
        runsCompleted: 0,
      },
    ],
    memories: [
      {
        id: makeId('mem'),
        category: 'institutional',
        subject: 'Project Identity & Governance',
        content: 'CAPODECINA MACHINA is an ATLIERS institutional AI intelligence system owned by Founder LA NOX. All Level 2-4 actions require explicit Founder approval.',
        episteme: 'verified',
        importance: 10,
        source: 'Master Directive',
        tags: ['identity', 'atliers', 'governance'],
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('mem'),
        category: 'institutional',
        subject: 'Target Hardware Envelope',
        content: 'Target local workstation is a Lenovo LOQ laptop: Intel Core i7 13th Gen, NVIDIA RTX 4050 Laptop GPU (6 GB VRAM), 16 GB RAM, Windows 11 with WSL2 Ubuntu.',
        episteme: 'verified',
        importance: 9,
        source: 'Master Directive',
        tags: ['hardware', 'vram', 'windows'],
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('mem'),
        category: 'procedural',
        subject: 'V1 Preservation Rule',
        content: 'Never overwrite the original V1 project at D:\\ATLIERS\\CAPODECINA-MACHINA. Develop all V2 architecture inside a clean isolated workspace.',
        episteme: 'verified',
        importance: 10,
        source: 'Master Directive',
        tags: ['backup', 'v1', 'policy'],
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('mem'),
        category: 'semantic',
        subject: 'Hybrid Provider Strategy',
        content: '6 GB VRAM constrains local inference to quantized 4-bit models around 3B-7B parameters. Route deep planning, multi-agent coordination, and search grounding to cloud providers.',
        episteme: 'verified',
        importance: 8,
        source: 'Architecture Decision M1',
        tags: ['models', 'routing', 'hybrid'],
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('mem'),
        category: 'working',
        subject: 'Local Voice Calibration',
        content: 'Voice module defaults to en-IN with Hindi/Hinglish (hi-IN) switchable profile; fallback operates cleanly without microphone hardware.',
        episteme: 'assumption',
        importance: 6,
        source: 'Voice Engine Init',
        tags: ['voice', 'hindi', 'hinglish'],
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    conversations: [
      {
        id: makeId('thr'),
        title: 'Command Initialization Briefing',
        createdAt: ts,
        updatedAt: ts,
        messages: [
          {
            id: makeId('msg'),
            role: 'assistant',
            content:
              'CAPODECINA MACHINA command core is active for ATLIERS. Persistent memory, multi-agent orchestration, grounded research, sandboxed workspace tools, voice controls, and 5-level governance are wired. Issue a directive, ask in English or Hinglish, or launch a coordinated multi-agent mission.',
            model: 'gemini-helium',
            createdAt: ts,
          },
        ],
      },
    ],
    missions: [],
    tasks: [
      {
        id: makeId('tsk'),
        title: 'M0 · Audit existing V1 repository at D:\\ATLIERS\\CAPODECINA-MACHINA',
        description: 'Requires local Windows 11 host access; original V1 project remains untouched from this cloud deployment.',
        milestone: 'M0',
        assigneeAgentId: 'orchestrator',
        priority: 'high',
        permissionLevel: 0,
        status: 'BLOCKED',
        evidence: 'External host path D:\\ATLIERS is unreachable from cloud runtime.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M1 · System architecture & hybrid routing design',
        description: 'Define modular provider registry, 7-category memory schema, 5-level permission model, and MARK-LVIII UI system.',
        milestone: 'M1',
        assigneeAgentId: 'planning',
        priority: 'critical',
        permissionLevel: 0,
        status: 'PASSED',
        evidence: 'Documented in docs/SYSTEM_ARCHITECTURE.md and docs/TECHNOLOGY_SELECTION.md.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M3 · Core intelligence & provider telemetry',
        description: 'Server-side Gemini Interactions API wrapper with retry backoff, timeouts, fallback routing, and usage log.',
        milestone: 'M3',
        assigneeAgentId: 'coding',
        priority: 'critical',
        permissionLevel: 1,
        status: 'IMPLEMENTED',
        evidence: 'server/gemini.ts + /api/providers endpoints active.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M4 · 7-category persistent memory & conflict detection',
        description: 'Disk-persisted atomic store with epistemic tagging, conflict flagging, backup snapshots, and export/import.',
        milestone: 'M4',
        assigneeAgentId: 'memory',
        priority: 'critical',
        permissionLevel: 1,
        status: 'IMPLEMENTED',
        evidence: 'server/store.ts + Memory Explorer UI active.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M5 · Voice engine (English & Hindi/Hinglish)',
        description: 'Web Speech API push-to-talk STT and configurable TTS with graceful hardware fallback.',
        milestone: 'M5',
        assigneeAgentId: 'execution',
        priority: 'medium',
        permissionLevel: 0,
        status: 'IMPLEMENTED',
        evidence: 'Voice Control Center wired to live AI conversation endpoint.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M7 · 10-agent orchestration engine',
        description: 'CEO / Orchestrator decomposes goals and executes specialist agent steps sequentially with audit logging.',
        milestone: 'M7',
        assigneeAgentId: 'orchestrator',
        priority: 'critical',
        permissionLevel: 2,
        status: 'IMPLEMENTED',
        evidence: 'POST /api/missions runs live Gemini multi-agent workflows.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M9 · Grounded research engine with real citations',
        description: 'Google Search grounding via Interactions API extracting real url_citation entries.',
        milestone: 'M9',
        assigneeAgentId: 'research',
        priority: 'high',
        permissionLevel: 0,
        status: 'IMPLEMENTED',
        evidence: 'POST /api/research extracts verified URLs from tool output.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M10 · Founder auth, RBAC approvals & emergency stop',
        description: 'Scrypt-hashed passcode claim/login, Level 2-4 approval queue, append-only audit log, and Emergency Stop lock.',
        milestone: 'M10',
        assigneeAgentId: 'security',
        priority: 'critical',
        permissionLevel: 3,
        status: 'TESTING',
        evidence: 'Run diagnostic checks in Logs & Diagnostics to verify gating.',
        createdAt: ts,
        updatedAt: ts,
      },
      {
        id: makeId('tsk'),
        title: 'M13 · Windows 11 executable & installer packaging',
        description: 'Compile desktop shell (Tauri/Electron) and NSIS/WiX installer for Lenovo LOQ RTX 4050 target.',
        milestone: 'M13',
        assigneeAgentId: 'execution',
        priority: 'high',
        permissionLevel: 3,
        status: 'BLOCKED',
        evidence: 'Requires Windows 11 build host and Founder sign-off on desktop shell choice.',
        createdAt: ts,
        updatedAt: ts,
      },
    ],
    research: [],
    approvals: [],
    auditLogs: [
      {
        id: makeId('aud'),
        timestamp: ts,
        actor: 'MACHINA Core',
        subsystem: 'bootstrap',
        action: 'Workspace initialized with institutional seed records',
        level: 0,
        outcome: 'allowed',
        details: 'Created default agent roster, verified baseline memories, and seeded 12 docs in machina_workspace/docs.',
      },
    ],
    modelUsage: [],
    oracleEvents: [],
    oracleForecasts: [],
    auditIncidents: [],
    auditReports: [],
    repairJobs: [],
    improvementProposals: [],
    cycleRuns: [],
    cycleConfig: {
      enabled: false,
      intervalMinutes: 30,
      maxCyclesPerHour: 4,
      runsInLastHour: 0,
      autoRepairLowRisk: true,
    },
  };
}

let dbCache: MachinaDatabase | null = null;

export function getDb(): MachinaDatabase {
  if (dbCache) return dbCache;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    dbCache = createDefaultDatabase();
    saveDb();
    return dbCache;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    dbCache = JSON.parse(raw) as MachinaDatabase;
    // Backfill newly added local LLM routing settings on existing stores
    if (!dbCache.settings.activeProvider) dbCache.settings.activeProvider = 'gemini_cloud';
    if (!dbCache.settings.defaultProviderId) {
      dbCache.settings.defaultProviderId =
        dbCache.settings.activeProvider === 'ollama_local' ? 'ollama_local' : 'gemini_cloud';
    }
    if (!dbCache.settings.localEndpoint) dbCache.settings.localEndpoint = process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434';
    if (!dbCache.settings.localApiFormat) dbCache.settings.localApiFormat = 'ollama';
    if (!dbCache.settings.localConnectionMode) dbCache.settings.localConnectionMode = 'browser';
    if (!dbCache.settings.localModel) dbCache.settings.localModel = 'qwen2.5:7b-instruct-q4_K_M';
    if (dbCache.settings.founderName === 'Alok Sanghavi') {
      dbCache.settings.founderName = 'LA NOX';
      saveDb();
    }
    if (!Array.isArray(dbCache.oracleEvents)) dbCache.oracleEvents = [];
    if (!Array.isArray(dbCache.oracleForecasts)) dbCache.oracleForecasts = [];
    if (!Array.isArray(dbCache.auditIncidents)) dbCache.auditIncidents = [];
    if (!Array.isArray(dbCache.auditReports)) dbCache.auditReports = [];
    if (!Array.isArray(dbCache.repairJobs)) dbCache.repairJobs = [];
    if (!Array.isArray(dbCache.improvementProposals)) dbCache.improvementProposals = [];
    if (!Array.isArray(dbCache.cycleRuns)) dbCache.cycleRuns = [];
    if (!dbCache.cycleConfig) {
      dbCache.cycleConfig = {
        enabled: false,
        intervalMinutes: 30,
        maxCyclesPerHour: 4,
        runsInLastHour: 0,
        autoRepairLowRisk: true,
      };
    }
    return dbCache;
  } catch {
    dbCache = createDefaultDatabase();
    saveDb();
    return dbCache;
  }
}

export function saveDb(): void {
  if (!dbCache) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(dbCache, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function appendAudit(entry: {
  actor: string;
  subsystem: string;
  action: string;
  level: PermissionLevel;
  outcome: AuditLogEntry['outcome'];
  details: string;
}): AuditLogEntry {
  const db = getDb();
  const record: AuditLogEntry = {
    id: makeId('aud'),
    timestamp: nowIso(),
    ...entry,
  };
  db.auditLogs.unshift(record);
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
  saveDb();
  return record;
}

export function createBackupSnapshot(): BackupSnapshot {
  const db = getDb();
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const payload = JSON.stringify(db, null, 2);
  const checksum = crypto.createHash('sha256').update(payload).digest('hex');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `machina-backup-${stamp}.json`;
  const target = path.resolve(BACKUP_DIR, filename);
  fs.writeFileSync(target, payload, 'utf8');
  return {
    id: makeId('bak'),
    filename,
    checksum,
    sizeBytes: Buffer.byteLength(payload, 'utf8'),
    createdAt: nowIso(),
  };
}

export function listBackups(): BackupSnapshot[] {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((filename) => {
      const full = path.resolve(BACKUP_DIR, filename);
      const content = fs.readFileSync(full, 'utf8');
      const stat = fs.statSync(full);
      return {
        id: filename,
        filename,
        checksum: crypto.createHash('sha256').update(content).digest('hex'),
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function restoreBackup(filename: string): void {
  const safeName = path.basename(filename);
  const target = path.resolve(BACKUP_DIR, safeName);
  if (!target.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(target)) {
    throw new Error('Backup snapshot not found.');
  }
  const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as MachinaDatabase;
  if (!parsed || !Array.isArray(parsed.memories) || !Array.isArray(parsed.agents)) {
    throw new Error('Invalid backup structure.');
  }
  // Preserve current founderAuth hash so restoring data cannot wipe claimed auth
  const currentAuth = getDb().founderAuth;
  dbCache = { ...parsed, founderAuth: currentAuth.hash ? currentAuth : parsed.founderAuth };
  saveDb();
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2)
  );
}

export function searchMemories(query: string, category?: string, episteme?: string): MemoryItem[] {
  const db = getDb();
  let items = db.memories.slice();
  if (category && category !== 'all') {
    items = items.filter((m) => m.category === category);
  }
  if (episteme && episteme !== 'all') {
    items = items.filter((m) => m.episteme === episteme);
  }
  const q = query.trim();
  if (!q) {
    return items.sort((a, b) => b.importance - a.importance || b.updatedAt.localeCompare(a.updatedAt));
  }
  const qTokens = tokenize(q);
  const lower = q.toLowerCase();
  return items
    .map((m) => {
      const hay = `${m.subject} ${m.content} ${m.tags.join(' ')}`.toLowerCase();
      let score = 0;
      if (hay.includes(lower)) score += 6;
      const mTokens = tokenize(hay);
      for (const tok of qTokens) {
        if (mTokens.has(tok)) score += 2;
      }
      score += m.importance * 0.15;
      return { ...m, score: Number(score.toFixed(2)) };
    })
    .filter((m) => (m.score ?? 0) > m.importance * 0.15)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

export function detectMemoryConflict(subject: string, content: string): { duplicate?: MemoryItem; conflict?: MemoryItem } {
  const db = getDb();
  const normSubj = subject.trim().toLowerCase();
  const normContent = content.trim().toLowerCase();
  const newTokens = tokenize(`${subject} ${content}`);
  const negationWords = ['not', 'never', 'no longer', 'disabled', 'replaced', 'false', 'cannot'];

  for (const existing of db.memories) {
    if (existing.subject.trim().toLowerCase() === normSubj && existing.content.trim().toLowerCase() === normContent) {
      return { duplicate: existing };
    }
    const exTokens = tokenize(`${existing.subject} ${existing.content}`);
    let overlap = 0;
    for (const t of newTokens) {
      if (exTokens.has(t)) overlap += 1;
    }
    const similarity = newTokens.size > 0 ? overlap / Math.min(newTokens.size, Math.max(exTokens.size, 1)) : 0;
    const sameSubject = existing.subject.trim().toLowerCase() === normSubj;
    const contentDiffers = existing.content.trim().toLowerCase() !== normContent;
    const hasNegationDelta = negationWords.some((w) => normContent.includes(w) !== existing.content.toLowerCase().includes(w));
    if ((sameSubject && contentDiffers) || (similarity >= 0.65 && contentDiffers && hasNegationDelta)) {
      return { conflict: existing };
    }
  }
  return {};
}

export function addMemoryEntry(input: {
  category: MemoryCategory;
  subject: string;
  content: string;
  episteme?: EpistemeStatus;
  importance?: number;
  source?: string;
  tags?: string[];
  allowDuplicate?: boolean;
}): { item: MemoryItem; status: 'created' | 'duplicate' | 'conflict_flagged' } {
  const db = getDb();
  const check = detectMemoryConflict(input.subject, input.content);
  if (check.duplicate && !input.allowDuplicate) {
    return { item: check.duplicate, status: 'duplicate' };
  }
  const ts = nowIso();
  const episteme: EpistemeStatus = check.conflict ? 'conflicting' : (input.episteme ?? 'assumption');
  const item: MemoryItem = {
    id: makeId('mem'),
    category: input.category,
    subject: input.subject.trim(),
    content: input.content.trim(),
    episteme,
    importance: Math.min(10, Math.max(1, Math.round(input.importance ?? 5))),
    source: (input.source || 'Founder Input').trim(),
    tags: (input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
    conflictWithId: check.conflict?.id,
    createdAt: ts,
    updatedAt: ts,
  };
  db.memories.unshift(item);
  saveDb();
  return { item, status: check.conflict ? 'conflict_flagged' : 'created' };
}

export function getMemoryCounts(): Record<MemoryCategory, number> {
  const counts: Record<MemoryCategory, number> = {
    working: 0,
    short_term: 0,
    long_term: 0,
    episodic: 0,
    semantic: 0,
    procedural: 0,
    institutional: 0,
  };
  for (const m of getDb().memories) {
    counts[m.category] = (counts[m.category] ?? 0) + 1;
  }
  return counts;
}

// Founder Authentication (scrypt + random salt + env override)
export function hashPasscode(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPasscode(passcode: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function isEnvPasscodeActive(): boolean {
  return Boolean(process.env.MACHINA_FOUNDER_PASSCODE && process.env.MACHINA_FOUNDER_PASSCODE.trim().length > 0);
}

export function isAuthClaimed(): boolean {
  return isEnvPasscodeActive() || Boolean(getDb().founderAuth.hash && getDb().founderAuth.salt);
}

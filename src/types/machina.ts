export type ModuleId =
  | 'command'
  | 'conversation'
  | 'agents'
  | 'memory'
  | 'voice'
  | 'models'
  | 'hands'
  | 'tasks'
  | 'research'
  | 'security'
  | 'monitoring'
  | 'docs'
  | 'settings'
  | 'logs'
  | 'world'
  | 'oracle'
  | 'events'
  | 'pred_history'
  | 'pred_accuracy'
  | 'audit'
  | 'bugs'
  | 'repairs'
  | 'improvement'
  | 'approvals';

export type MemoryCategory =
  | 'working'
  | 'short_term'
  | 'long_term'
  | 'episodic'
  | 'semantic'
  | 'procedural'
  | 'institutional';

export type EpistemeStatus = 'verified' | 'assumption' | 'temporary' | 'conflicting';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  subject: string;
  content: string;
  episteme: EpistemeStatus;
  importance: number; // 1-10
  source: string;
  tags: string[];
  conflictWithId?: string;
  createdAt: string;
  updatedAt: string;
  score?: number;
}

export type PermissionLevel = 0 | 1 | 2 | 3 | 4;

export interface AgentProfile {
  id: string;
  name: string;
  role: string;
  description: string;
  tools: string[];
  permissionCeiling: PermissionLevel;
  contextBoundary: string;
  ioContract: string;
  status: 'idle' | 'active' | 'awaiting_approval' | 'halted' | 'error';
  lastActiveAt?: string;
  runsCompleted: number;
  lastSummary?: string;
  isCustomAcp?: boolean;
  acpRuntime?: string;
  acpCommand?: string;
}

export interface AgentRunStep {
  agentId: string;
  agentName: string;
  role: string;
  task: string;
  output: string;
  durationMs: number;
  model: string;
  status: 'completed' | 'blocked' | 'failed';
  createdAt: string;
}

export interface AgentMission {
  id: string;
  goal: string;
  status: 'running' | 'completed' | 'awaiting_approval' | 'halted' | 'failed';
  selectedAgents: string[];
  steps: AgentRunStep[];
  finalSynthesis?: string;
  approvalId?: string;
  error?: string;
  createdAt: string;
  completedAt?: string;
}

export type ModelEffortLevel = 'default' | 'minimal' | 'low' | 'medium' | 'high';
export type ModelAcceptsType = 'text' | 'images' | 'multimodal';
export type CustomProviderPreset = 'ollama' | 'lmstudio' | 'openai_compatible' | 'gemini';

export interface CustomModelSpec {
  id: string;
  displayName: string;
  contextWindow?: number;
  maxOutput?: number;
  efforts?: ModelEffortLevel;
  accepts?: ModelAcceptsType;
}

export interface CustomHeaderEntry {
  name: string;
  value: string;
  sensitive?: boolean;
}

export interface ProviderConfig {
  id: string;
  name: string;
  type: 'cloud' | 'local';
  endpoint: string;
  models: string[];
  activeModel: string;
  status: 'healthy' | 'degraded' | 'offline' | 'unconfigured';
  priority: number;
  maxTimeoutMs: number;
  retries: number;
  notes: string;
  lastCheckedAt?: string;
  lastLatencyMs?: number;
  isCustom?: boolean;
  preset?: CustomProviderPreset;
  apiFormat?: 'ollama' | 'openai' | 'gemini';
  runsOn?: LocalConnectionMode;
  modelSpecs?: CustomModelSpec[];
  headers?: CustomHeaderEntry[];
  apiKeyEnvRef?: string;
}

export interface ProviderRuntimeSecrets {
  apiKey?: string;
  headers?: CustomHeaderEntry[];
}

export interface ModelUsageEntry {
  id: string;
  providerId: string;
  model: string;
  subsystem: string;
  latencyMs: number;
  inputChars: number;
  outputChars: number;
  estimatedTokens: number;
  status: 'ok' | 'error' | 'timeout' | 'fallback';
  errorMessage?: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
  latencyMs?: number;
  memoryRefs?: string[];
  createdAt: string;
}

export interface ConversationThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
  createdAt: string;
}

export type AcceptanceStatus =
  | 'NOT STARTED'
  | 'IN DEVELOPMENT'
  | 'IMPLEMENTED'
  | 'TESTING'
  | 'PASSED'
  | 'FAILED'
  | 'BLOCKED';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  milestone: string;
  assigneeAgentId: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  permissionLevel: PermissionLevel;
  status: AcceptanceStatus;
  evidence?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchSource {
  title: string;
  url: string;
}

export interface ResearchBrief {
  id: string;
  query: string;
  summary: string;
  confidence: 'high' | 'medium' | 'low';
  uncertaintyNotes: string;
  sources: ResearchSource[];
  model: string;
  grounded: boolean;
  createdAt: string;
}

export interface ApprovalRequest {
  id: string;
  title: string;
  subsystem: string;
  permissionLevel: PermissionLevel;
  actionType: string;
  payload: Record<string, unknown>;
  riskNote: string;
  alternatives: string;
  requestedBy: string;
  status: 'pending' | 'approved' | 'denied';
  decidedBy?: string;
  decidedAt?: string;
  executionResult?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  subsystem: string;
  action: string;
  level: PermissionLevel;
  outcome: 'allowed' | 'queued' | 'approved' | 'denied' | 'blocked' | 'error';
  details: string;
}

export interface WorkspaceEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  updatedAt: string;
}

export interface BackupSnapshot {
  id: string;
  filename: string;
  checksum: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SystemMetrics {
  hostname: string;
  platform: string;
  arch: string;
  nodeVersion: string;
  cpuModel: string;
  cpuCores: number;
  loadAvg1m: number;
  memTotalBytes: number;
  memFreeBytes: number;
  memUsedBytes: number;
  processRssBytes: number;
  processHeapUsedBytes: number;
  uptimeSeconds: number;
  gpuStatus: string;
  targetHardwareProfile: string;
  runtimeMode: string;
  timestamp: string;
}

export type RoutingMode =
  | 'gemini_cloud'
  | 'ollama_local'
  | 'hybrid_local_first'
  | 'hybrid_cloud_first';

export type LocalApiFormat = 'ollama' | 'openai';
export type LocalConnectionMode = 'server' | 'browser';

export interface GovernanceSettings {
  emergencyStop: boolean;
  autoRequireApprovalFromLevel: PermissionLevel;
  founderName: string;
  organization: string;
  preferredModel: string;
  fallbackModel: string;
  activeProvider: RoutingMode;
  defaultProviderId?: string;
  localEndpoint: string;
  localApiFormat: LocalApiFormat;
  localConnectionMode: LocalConnectionMode;
  localModel: string;
  voiceLocale: 'en-IN' | 'en-US' | 'hi-IN';
  voiceRate: number;
  voicePitch: number;
  voiceAutoSpeak: boolean;
}

export interface AuthState {
  isClaimed: boolean;
  envPasscodeActive: boolean;
  authenticated: boolean;
  founderName: string;
  organization: string;
}

// =========================================================================
// ORACLE — WORLD INTELLIGENCE, FORECASTING & AUTONOMOUS SELF-EVOLUTION
// =========================================================================

export type OracleDomain =
  | 'news'
  | 'science'
  | 'ai_tech'
  | 'economy'
  | 'markets'
  | 'geopolitics'
  | 'climate'
  | 'industry'
  | 'historical';

export type ForecastHorizon = 'immediate' | 'short_term' | 'medium_term' | 'long_term';

export interface OracleSourceRef {
  title: string;
  url: string;
  domain: string;
  verified: boolean;
}

export interface OracleEvent {
  id: string;
  domain: OracleDomain;
  title: string;
  summary: string;
  signalStrength: number; // 1-10
  anomalyDetected: boolean;
  correlationTags: string[];
  sources: OracleSourceRef[];
  episteme: EpistemeStatus;
  confidence: 'high' | 'medium' | 'low';
  ingestedAt: string;
  model: string;
}

export interface ForecastScenario {
  label: 'Base' | 'Upside' | 'Downside';
  probabilityPct: number;
  outcome: string;
  triggers: string[];
}

export interface OracleForecast {
  id: string;
  question: string;
  domain: OracleDomain;
  horizon: ForecastHorizon;
  horizonWindow: string; // e.g. "Hours to days", "6-24 months"
  probabilityPct: number; // Primary event probability 0-100
  confidenceLowerPct: number;
  confidenceUpperPct: number;
  confidenceLevel: 'high' | 'medium' | 'low';
  scenarios: ForecastScenario[];
  knownFacts: string[];
  uncertainties: string[];
  keyDrivers: string[];
  risks: string[];
  opportunities: string[];
  recommendedActions: string[];
  resolutionCriteria: string;
  targetResolutionDate: string;
  sources: OracleSourceRef[];
  model: string;
  status: 'pending' | 'resolved_true' | 'resolved_false' | 'resolved_partial' | 'void';
  actualOutcome?: number; // 1, 0, or 0.5
  actualNotes?: string;
  brierScore?: number; // (p - o)^2
  resolvedAt?: string;
  createdAt: string;
}

export interface PredictionAccuracySummary {
  totalForecasts: number;
  pendingCount: number;
  resolvedCount: number;
  avgBrierScore: number | null; // lower is better (0 = perfect, 0.25 = coin flip)
  hitRatePct: number | null;
  calibrationBuckets: Array<{
    range: string;
    count: number;
    avgPredictedPct: number;
    observedRatePct: number;
  }>;
  byHorizon: Array<{
    horizon: ForecastHorizon;
    total: number;
    resolved: number;
    avgBrierScore: number | null;
  }>;
}

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low';
export type RepairStatus =
  | 'open'
  | 'proposal_ready'
  | 'awaiting_approval'
  | 'repaired_verified'
  | 'rolled_back'
  | 'wont_fix';

export interface AuditIncident {
  id: string;
  timestamp: string;
  severity: IncidentSeverity;
  category:
    | 'source_code'
    | 'dependencies'
    | 'security'
    | 'database'
    | 'memory'
    | 'provider'
    | 'model_perf'
    | 'agents'
    | 'permissions'
    | 'resources'
    | 'prediction'
    | 'backup'
    | 'reliability'
    | 'sandbox_bug';
  component: string;
  title: string;
  evidence: string;
  reproductionSteps: string;
  rootCause: string;
  proposedSolution: string;
  riskTier: 'low_reversible' | 'founder_approval_required';
  repairStatus: RepairStatus;
  validationResults?: string;
  resolvedAt?: string;
}

export interface AuditRunReport {
  id: string;
  ranAt: string;
  trigger: 'manual' | 'scheduled' | 'event' | 'cycle';
  checksPassed: number;
  checksWarned: number;
  checksFailed: number;
  incidentsCreated: number;
  durationMs: number;
  summary: string;
  metricsSnapshot: {
    memUsedPct: number;
    errorRatePct: number;
    avgLatencyMs: number;
    memoryTotal: number;
    memoryConflicts: number;
    backupsCount: number;
    avgBrierScore: number | null;
  };
}

export interface TestSuiteResult {
  passed: number;
  failed: number;
  details: Array<{ name: string; ok: boolean; message: string }>;
  durationMs: number;
}

export interface RepairJob {
  id: string;
  incidentId?: string;
  targetFile: string;
  sandboxDir: string;
  branchLabel: string;
  riskTier: 'low_reversible' | 'founder_approval_required';
  status: 'planned' | 'repaired_verified' | 'rolled_back' | 'awaiting_approval' | 'failed';
  rootCause: string;
  repairPlan: string;
  preChecksum: string;
  postChecksum: string;
  restoredChecksum?: string;
  beforeTests: TestSuiteResult;
  afterTests: TestSuiteResult;
  securityCheckPassed: boolean;
  rolledBack: boolean;
  rollbackReason?: string;
  diffSummary: string;
  createdAt: string;
  completedAt?: string;
}

export interface ImprovementProposal {
  id: string;
  title: string;
  category:
    | 'accuracy'
    | 'memory_retrieval'
    | 'prediction'
    | 'reliability'
    | 'latency'
    | 'resources'
    | 'security';
  rationale: string;
  expectedBenefit: number; // 1-10
  confidencePct: number; // 0-100
  costScore: number; // 1-10 (lower cheaper)
  riskScore: number; // 1-10 (lower safer)
  complexityScore: number; // 1-10
  priorityScore: number; // computed rank
  baselineMetric: string;
  measuredResult?: string;
  status: 'proposed' | 'in_sandbox' | 'verified_improved' | 'rejected_regression' | 'awaiting_approval';
  requiresFounderApproval: boolean;
  createdAt: string;
  evaluatedAt?: string;
}

export type CycleStage =
  | 'OBSERVE'
  | 'COLLECT'
  | 'UNDERSTAND'
  | 'REMEMBER'
  | 'ANALYZE'
  | 'PREDICT'
  | 'PLAN'
  | 'ACT'
  | 'AUDIT'
  | 'EVALUATE'
  | 'IMPROVE';

export interface CycleStageLog {
  stage: CycleStage;
  status: 'ok' | 'skipped' | 'halted' | 'error';
  summary: string;
  durationMs: number;
}

export interface AutonomousCycleRun {
  id: string;
  trigger: 'manual' | 'scheduled' | 'event';
  goal: string;
  status: 'running' | 'completed' | 'halted' | 'rate_limited' | 'failed';
  stages: CycleStageLog[];
  startedAt: string;
  completedAt?: string;
}

export interface CycleConfig {
  enabled: boolean;
  intervalMinutes: number;
  maxCyclesPerHour: number;
  lastRunAt?: string;
  runsInLastHour: number;
  autoRepairLowRisk: boolean;
}

export interface OverviewPayload {
  activeModel: string;
  activeProvider: RoutingMode;
  providers: ProviderConfig[];
  agents: AgentProfile[];
  tasks: TaskItem[];
  pendingApprovals: number;
  memoryCounts: Record<MemoryCategory, number>;
  memoryTotal: number;
  conflictingMemories: number;
  recentAudit: AuditLogEntry[];
  recentUsage: ModelUsageEntry[];
  emergencyStop: boolean;
  auth: AuthState;
  settings: GovernanceSettings;
  geminiConfigured: boolean;
  metrics: SystemMetrics;
  oracleSummary?: {
    eventCount: number;
    forecastCount: number;
    pendingForecasts: number;
    avgBrierScore: number | null;
    openIncidents: number;
    verifiedRepairs: number;
    rolledBackRepairs: number;
    cycleEnabled: boolean;
  };
}

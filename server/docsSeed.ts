export interface SeedDoc {
  filename: string;
  content: string;
}

export const INITIAL_PROJECT_DOCS: SeedDoc[] = [
  {
    filename: 'MASTER_REQUIREMENTS.md',
    content: `# MASTER REQUIREMENTS — CAPODECINA MACHINA
Organization: ATLIERS
Project Owner: LA NOX
Visual Direction: MARK-LVIII (Charcoal Black, Deep Graphite, Antique Gold, Controlled Cyan)

## Core Subsystems
1. MACHINA Core — Central Intelligence & Provider Routing
2. Memory Engine — 7-category persistent memory with epistemic status
3. Voice Engine — Speech-to-text, text-to-speech, English & Hindi/Hinglish
4. System Hands — Sandboxed workspace execution & 5-level permission engine
5. Agent Orchestration — 10 specialized agents coordinated by CEO / Orchestrator
6. Research & Knowledge Engine — Grounded web research with real source citations
7. Security & Institutional Governance — Founder authentication, RBAC, audit logs, emergency stop

## Runtime Scope Transparency
This interactive deployment executes as a full-stack web Intelligence Command Center (React + Express + server-side Gemini Interactions API). Windows 11 native controls, D:\\ATLIERS\\CAPODECINA-MACHINA inspection, local RTX 4050 VRAM inference, and NSIS/Inno installer packaging require execution on the target Lenovo LOQ host and are documented honestly as target-host tasks.`,
  },
  {
    filename: 'SYSTEM_ARCHITECTURE.md',
    content: `# SYSTEM ARCHITECTURE — CAPODECINA MACHINA

## Layered Design
- Presentation Layer: React 19 + TypeScript + Tailwind v4 (MARK-LVIII dark architectural console).
- API Layer: Express server exposing typed REST endpoints under /api/*.
- Intelligence Layer: @google/genai server-side client using Interactions API (gemini-helium default, gemini-3.5-flash-lite fallback) with retry backoff, timeouts, and structured telemetry.
- Orchestration Layer: CEO / Orchestrator plans missions, delegates to specialized agents, passes context sequentially, and checks governance policies.
- Persistence Layer: Atomic JSON store (./data/machina_store.json) with SHA-256 backup snapshots (./data/backups/) and full export/import recovery.
- Sandboxed Execution Layer: Strictly confined workspace directory (./machina_workspace/) using normalized path-boundary enforcement and allowlisted inspection tools.
- Governance Layer: Scrypt-hashed Founder authentication, bearer session tokens in memory, 5-level Permission Engine (Levels 0-4), pending approval workflow, append-only audit log, and Emergency Stop lock.`,
  },
  {
    filename: 'TECHNOLOGY_SELECTION.md',
    content: `# TECHNOLOGY SELECTION

## Active Stack (Cloud Web Deployment)
- Frontend: React 19, Vite 8, TypeScript, Tailwind CSS v4, Lucide Icons
- Backend: Node.js, Express 4, tsx (dev), esbuild bundle (prod)
- AI Provider: @google/genai Interactions API (gemini-helium, gemini-3.5-flash-lite)
- Search Grounding: Built-in google_search tool via Interactions API
- Voice: Browser Web Speech API (SpeechRecognition + SpeechSynthesis, en-IN / en-US / hi-IN)
- Crypto & Auth: Node crypto.scryptSync, timingSafeEqual, randomBytes(32)

## Target Local Host Additions (Lenovo LOQ · i7-13th Gen · RTX 4050 6GB · 16GB RAM)
- Local LLM Runtime: Ollama with quantized 4-bit models (<= 4.5GB VRAM budget)
- Desktop Shell: Tauri v2 or Electron wrapper around the built web UI
- Packaging: WiX / NSIS Windows 11 installer (pending target Windows host)`,
  },
  {
    filename: 'DEVELOPMENT_ROADMAP.md',
    content: `# DEVELOPMENT ROADMAP — MILESTONES M0 TO M14

- M0 Investigation & Requirements: Completed for cloud workspace scope; local V1 path D:\\ATLIERS\\CAPODECINA-MACHINA requires host access.
- M1 Architecture & Tech Decisions: Completed.
- M2 Environment & Project Foundation: Completed.
- M3 MACHINA Core Intelligence: Implemented (Provider registry, routing, retry, telemetry).
- M4 Persistent Memory Engine: Implemented (7 categories, epistemic tagging, conflict detection, snapshots).
- M5 Voice Engine: Implemented (Web Speech API, en-IN / en-US / hi-IN, graceful hardware fallback).
- M6 Desktop / Command Interface: Implemented (MARK-LVIII, all 14 views wired).
- M7 Agent Orchestration: Implemented (10 specialist agents, live multi-step execution).
- M8 System Hands: Implemented (Sandboxed workspace, allowlisted tools, Levels 0-4).
- M9 Research Engine: Implemented (Google Search grounding with extracted url_citation links).
- M10 Security & Governance: Implemented (Founder scrypt auth, RBAC approvals, audit log, emergency stop).
- M11 System Integration: Verified via full-stack build & API wiring.
- M12 Testing & Optimization: Automated API verification ready inside Diagnostics.
- M13 Windows Packaging: BLOCKED (requires Windows 11 host toolchain).
- M14 Final Acceptance: Pending Founder review (LA NOX).`,
  },
  {
    filename: 'RISK_REGISTER.md',
    content: `# RISK REGISTER

1. R1 — Host Filesystem Separation (HIGH): D:\\ATLIERS\\CAPODECINA-MACHINA is inaccessible from cloud sandbox. Mitigation: All operations execute safely inside ./machina_workspace/; V1 remains completely untouched.
2. R2 — GPU Inference Limit (MEDIUM): Target RTX 4050 6GB VRAM limits local model size. Mitigation: Hybrid cloud/local provider registry prioritizes gemini-helium with offline Ollama slot reserved for 4-bit quantized models.
3. R3 — Unverified Memory Hallucination (MEDIUM): Uncertain outputs could corrupt long-term memory. Mitigation: Epistemic status separates verified/assumption/temporary/conflicting entries; AI writes default to assumption until Founder verifies.
4. R4 — Unauthorized Execution (HIGH): Arbitrary shell commands pose critical risk. Mitigation: Zero raw shell execution; allowlisted sandbox operations + Levels 2-4 require explicit Founder approval + Emergency Stop switch.
5. R5 — API Key Exposure (HIGH): Client-side keys are unsafe. Mitigation: All Gemini API calls execute exclusively on Express server using process.env.GEMINI_API_KEY.`,
  },
  {
    filename: 'PROJECT_STATUS.md',
    content: `# PROJECT STATUS — CAPODECINA MACHINA

Owner: LA NOX | Organization: ATLIERS
Active Build: Web Command Center v2.0

Every live task and acceptance status is synchronized directly inside the Task Manager module. Inspect System Monitoring for live runtime CPU/RAM telemetry and Logs & Diagnostics to execute the live subsystem self-check suite.`,
  },
  {
    filename: 'CHANGELOG.md',
    content: `# CHANGELOG

## v2.0.0 — Initial Engineering Release (Command Center)
- Established MARK-LVIII visual architecture (charcoal, graphite, antique gold, controlled cyan).
- Built full-stack Express + React architecture with server-side @google/genai Interactions API.
- Added persistent 7-category Memory Engine with epistemic tracking and conflict detection.
- Added 10-role Agent Orchestration Engine with real multi-step mission execution.
- Added Research Center with Google Search grounding and extracted citation URLs.
- Added Sandboxed System Hands workspace with 5-level Permission Engine and Approval Queue.
- Added Scrypt-backed Founder Authentication, Audit Log, Emergency Stop, and Backup Snapshots.
- Added browser Voice Control Center supporting en-IN, en-US, and hi-IN speech synthesis and recognition.`,
  },
  {
    filename: 'TEST_REPORT.md',
    content: `# TEST REPORT

Use the Logs & Diagnostics module -> "Run Diagnostic Suite" button to run real live checks against:
- Persistent store read/write integrity & SHA-256 backup check
- Sandbox path traversal rejection test
- Permission Engine Level 3 approval gating test
- Epistemic memory conflict detection test
- Gemini provider connectivity & latency check

No synthetic or fabricated pass counts are hardcoded.`,
  },
  {
    filename: 'SECURITY_REPORT.md',
    content: `# SECURITY REPORT

Implemented Safeguards:
- Server-only Gemini API key via process.env.GEMINI_API_KEY (never bundled to client).
- Founder passcode hashed with random 16-byte salt + crypto.scryptSync, verified with crypto.timingSafeEqual.
- Optional MACHINA_FOUNDER_PASSCODE env override; one-time first-run claim when unset.
- Session bearer tokens stored in React memory only (never localStorage or sessionStorage).
- Strict sandbox path resolution using path.resolve + path.sep boundary verification inside ./machina_workspace/.
- Zero shell command execution from untrusted or AI-generated strings.
- Mandatory Level 2-4 approval gating + global Emergency Stop kill switch.
- Append-only Audit Log capturing actor, subsystem, level, outcome, and timestamp.`,
  },
  {
    filename: 'INSTALLATION_GUIDE.md',
    content: `# INSTALLATION GUIDE

## Running Locally (Windows 11 / WSL2 / Node.js 22+)
1. Copy repository files into D:\\ATLIERS\\CAPODECINA-MACHINA-V2 (do not overwrite V1).
2. Install dependencies: npm install
3. Configure environment variables in .env (GEMINI_API_KEY, optional MACHINA_FOUNDER_PASSCODE).
4. Start development server: npm run dev
5. Open http://localhost:3000 in a Chromium browser for full Web Speech voice support.
6. Production build: npm run build && npm run start

## Backup & Recovery
- Primary store: ./data/machina_store.json
- Snapshots: ./data/backups/*.json (SHA-256 verified)
- Restore snapshots directly inside Security & Governance or Settings.`,
  },
  {
    filename: 'USER_MANUAL.md',
    content: `# USER MANUAL — CAPODECINA MACHINA

1. Main Command Center: Live overview of active model, providers, memory breakdown, pending approvals, agent roster, and host metrics.
2. AI Conversation: Persistent multi-turn thread with live Gemini reasoning, automatic memory context retrieval, and optional memory save.
3. Live Agent Operations: Dispatch goals to the CEO / Orchestrator, watch real specialist execution steps, and inspect outputs.
4. Memory Explorer: Filter across all 7 memory types, inspect epistemic tags (verified, assumption, temporary, conflicting), resolve conflicts, and export/backup memory.
5. Voice Control Center: English & Hindi/Hinglish push-to-talk and natural speech synthesis connected to the AI conversation engine.
6. Model & Provider Management: Inspect provider health, active/fallback models, timeouts, retries, and real token/latency logs.
7. System Hands: Browse, create, inspect, and validate files strictly inside the sandboxed workspace, plus queue Level 2-4 actions for approval.
8. Task Manager: Track milestones M0-M14 with real acceptance status transitions.
9. Research Center: Grounded web research using live Google Search with real verified citations and confidence reporting.
10. Security & Permissions: Founder login/claim, Emergency Stop switch, Pending Approval Queue, and Backup Snapshots.`,
  },
  {
    filename: 'FOUNDER_ACCEPTANCE_REPORT.md',
    content: `# FOUNDER ACCEPTANCE REPORT

Project: CAPODECINA MACHINA
Organization: ATLIERS
Project Owner: LA NOX
Acceptance Status: PENDING FOUNDER REVIEW

## Verified in Cloud Build
- Full-stack UI & API operational with persistent disk storage.
- Live Gemini Interactions API routing, multi-agent orchestration, and Search-grounded research.
- Real 7-category memory engine with epistemic separation and conflict flagging.
- Real Founder authentication (scrypt), Permission Engine (Levels 0-4), Approval Queue, Audit Log, Emergency Stop.
- Real sandboxed file workspace with traversal protection.

## Pending Target-Host Verification (Windows 11 Lenovo LOQ)
- Native desktop shell packaging / executable installer (M13).
- Local V1 inspection at D:\\ATLIERS\\CAPODECINA-MACHINA.
- Local GPU / RTX 4050 6GB VRAM Ollama inference verification.
- Local microphone / wake-word audio routing test on physical hardware.`,
  },
];

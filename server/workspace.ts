import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { WorkspaceEntry } from '../src/types/machina.ts';
import { INITIAL_PROJECT_DOCS } from './docsSeed.ts';

export const WORKSPACE_ROOT = path.resolve(process.cwd(), 'machina_workspace');
export const DOCS_DIR = path.resolve(WORKSPACE_ROOT, 'docs');

export function ensureWorkspaceSeeded(): void {
  fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
  fs.mkdirSync(DOCS_DIR, { recursive: true });
  fs.mkdirSync(path.resolve(WORKSPACE_ROOT, 'notes'), { recursive: true });
  fs.mkdirSync(path.resolve(WORKSPACE_ROOT, 'exports'), { recursive: true });
  fs.mkdirSync(path.resolve(WORKSPACE_ROOT, 'data'), { recursive: true });

  for (const doc of INITIAL_PROJECT_DOCS) {
    const target = resolveSafePath(path.join('docs', doc.filename));
    if (!fs.existsSync(target)) {
      fs.writeFileSync(target, doc.content, 'utf8');
    }
  }

  const sampleNotes = path.resolve(WORKSPACE_ROOT, 'notes', 'founder_brief.txt');
  if (!fs.existsSync(sampleNotes)) {
    fs.writeFileSync(
      sampleNotes,
      'ATLIERS — CAPODECINA MACHINA V2\nProject Owner: LA NOX\nTarget Hardware Profile: Lenovo LOQ · Intel Core i7-13th Gen · RTX 4050 6 GB VRAM · 16 GB RAM · Windows 11.\n\nUse System Hands to manage notes, docs, JSON datasets, and exports safely within this sandbox.',
      'utf8'
    );
  }

  const sampleData = path.resolve(WORKSPACE_ROOT, 'data', 'hardware_profile.json');
  if (!fs.existsSync(sampleData)) {
    fs.writeFileSync(
      sampleData,
      JSON.stringify(
        {
          project: 'CAPODECINA MACHINA',
          organization: 'ATLIERS',
          owner: 'LA NOX',
          target_device: 'Lenovo LOQ',
          cpu: 'Intel Core i7 13th Gen',
          gpu: 'NVIDIA RTX 4050 Laptop GPU',
          vram_gb: 6,
          ram_gb: 16,
          os: 'Windows 11 + WSL2 Ubuntu',
          original_v1_path: 'D:\\ATLIERS\\CAPODECINA-MACHINA',
          v2_path: 'D:\\ATLIERS\\CAPODECINA-MACHINA-V2',
        },
        null,
        2
      ),
      'utf8'
    );
  }
}

export function resolveSafePath(relativePath: string): string {
  const cleaned = (relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned.includes('\0')) {
    throw new Error('Invalid path character detected.');
  }
  const resolved = path.resolve(WORKSPACE_ROOT, cleaned);
  if (resolved !== WORKSPACE_ROOT && !resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
    throw new Error('Access denied: path escapes sandboxed workspace boundary.');
  }
  return resolved;
}

export function listWorkspace(relativeDir = ''): WorkspaceEntry[] {
  const targetDir = resolveSafePath(relativeDir);
  if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
    throw new Error('Directory not found inside workspace.');
  }
  const entries = fs.readdirSync(targetDir, { withFileTypes: true });
  return entries
    .map((entry) => {
      const fullPath = path.join(targetDir, entry.name);
      const stat = fs.statSync(fullPath);
      const rel = path.relative(WORKSPACE_ROOT, fullPath).replace(/\\/g, '/');
      return {
        name: entry.name,
        path: rel,
        isDirectory: entry.isDirectory(),
        size: stat.size,
        updatedAt: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export function readWorkspaceFile(relativePath: string): { path: string; content: string; size: number; sha256: string } {
  const target = resolveSafePath(relativePath);
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    throw new Error('File not found inside workspace.');
  }
  const stat = fs.statSync(target);
  if (stat.size > 512 * 1024) {
    throw new Error('File exceeds 512 KB preview limit.');
  }
  const content = fs.readFileSync(target, 'utf8');
  const sha256 = crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
  return {
    path: path.relative(WORKSPACE_ROOT, target).replace(/\\/g, '/'),
    content,
    size: stat.size,
    sha256,
  };
}

export function writeWorkspaceFile(relativePath: string, content: string): { path: string; size: number; sha256: string } {
  if (!relativePath || !relativePath.trim()) {
    throw new Error('A valid relative file path is required.');
  }
  const target = resolveSafePath(relativePath);
  if (target === WORKSPACE_ROOT) {
    throw new Error('Cannot overwrite workspace root.');
  }
  const allowedExt = ['.md', '.txt', '.json', '.csv', '.log', '.yaml', '.yml', '.ts', '.tsx', '.py'];
  const ext = path.extname(target).toLowerCase();
  if (!allowedExt.includes(ext)) {
    throw new Error(`File extension "${ext || 'none'}" is not allowlisted for workspace writes.`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  const sha256 = crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
  return {
    path: path.relative(WORKSPACE_ROOT, target).replace(/\\/g, '/'),
    size: Buffer.byteLength(content, 'utf8'),
    sha256,
  };
}

export function deleteWorkspaceFile(relativePath: string): { deleted: string } {
  const target = resolveSafePath(relativePath);
  if (target === WORKSPACE_ROOT) {
    throw new Error('Cannot delete workspace root.');
  }
  if (!fs.existsSync(target)) {
    throw new Error('File does not exist.');
  }
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    throw new Error('Directory deletion is blocked by sandbox policy.');
  }
  fs.unlinkSync(target);
  return { deleted: path.relative(WORKSPACE_ROOT, target).replace(/\\/g, '/') };
}

export function runAllowlistedTool(toolName: string, targetPath = ''): { tool: string; output: string } {
  switch (toolName) {
    case 'workspace_stats': {
      let files = 0;
      let dirs = 0;
      let totalBytes = 0;
      const walk = (dir: string) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            dirs += 1;
            walk(full);
          } else {
            files += 1;
            totalBytes += fs.statSync(full).size;
          }
        }
      };
      walk(WORKSPACE_ROOT);
      return {
        tool: toolName,
        output: `Workspace Root: machina_workspace\nDirectories: ${dirs}\nFiles: ${files}\nTotal Size: ${totalBytes.toLocaleString()} bytes`,
      };
    }
    case 'validate_json': {
      const f = readWorkspaceFile(targetPath || 'data/hardware_profile.json');
      const parsed = JSON.parse(f.content);
      const keys = typeof parsed === 'object' && parsed !== null ? Object.keys(parsed) : [];
      return {
        tool: toolName,
        output: `JSON VALID: ${f.path}\nSHA-256 (prefix): ${f.sha256}\nTop-level Keys (${keys.length}): ${keys.join(', ')}`,
      };
    }
    case 'docs_index': {
      const entries = listWorkspace('docs').filter((e) => !e.isDirectory);
      const lines = entries.map((e) => `- ${e.name} (${e.size} bytes)`);
      return {
        tool: toolName,
        output: `Documentation Vault (${entries.length} documents):\n${lines.join('\n')}`,
      };
    }
    case 'hash_file': {
      const f = readWorkspaceFile(targetPath || 'notes/founder_brief.txt');
      const fullHash = crypto.createHash('sha256').update(f.content).digest('hex');
      return {
        tool: toolName,
        output: `File: ${f.path}\nSize: ${f.size} bytes\nSHA-256: ${fullHash}`,
      };
    }
    default:
      throw new Error(`Tool "${toolName}" is not in the allowlisted safe tool registry.`);
  }
}

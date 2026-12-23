import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { WorkspaceEntry } from '../types/machina.ts';
import { FileText, Folder, Save, Terminal, Trash2 } from 'lucide-react';

interface Props {
  initialDir?: string;
  onRefreshOverview: () => void;
}

export function HandsView({ initialDir = '', onRefreshOverview }: Props) {
  const [dir, setDir] = useState(initialDir);
  const [entries, setEntries] = useState<WorkspaceEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState('');
  const [fileContent, setFileContent] = useState('');
  const [fileSha, setFileSha] = useState('');
  const [newPath, setNewPath] = useState('');
  const [toolOutput, setToolOutput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDir = async (targetDir: string) => {
    setError(null);
    try {
      const data = await apiFetch<{ dir: string; entries: WorkspaceEntry[] }>(
        `/api/workspace/list?dir=${encodeURIComponent(targetDir)}`
      );
      setDir(data.dir);
      setEntries(data.entries);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to list workspace directory.');
    }
  };

  useEffect(() => {
    loadDir(initialDir);
  }, [initialDir]);

  const openFile = async (filePath: string) => {
    setError(null);
    setNotice(null);
    try {
      const data = await apiFetch<{ path: string; content: string; sha256: string }>(
        `/api/workspace/file?path=${encodeURIComponent(filePath)}`
      );
      setSelectedPath(data.path);
      setFileContent(data.content);
      setFileSha(data.sha256);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read file.');
    }
  };

  const handleSave = async () => {
    const target = selectedPath || newPath.trim();
    if (!target) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ ok?: boolean; queued?: boolean; file?: { path: string; sha256: string } }>(
        '/api/workspace/file',
        {
          method: 'POST',
          body: JSON.stringify({ path: target, content: fileContent }),
        }
      );
      if (res.queued) {
        setNotice(`Write queued as Level 2 Approval Request for "${target}". Decide in Security & Governance.`);
      } else if (res.file) {
        setSelectedPath(res.file.path);
        setFileSha(res.file.sha256);
        setNewPath('');
        setNotice(`Saved ${res.file.path} (sha256:${res.file.sha256}).`);
        loadDir(dir);
      }
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.');
    }
  };

  const handleQueueDelete = async () => {
    if (!selectedPath) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/workspace/file?path=${encodeURIComponent(selectedPath)}`, {
        method: 'DELETE',
      });
      setNotice(`Level 3 delete request queued for "${selectedPath}". Approve or deny in Security & Governance.`);
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete request failed.');
    }
  };

  const runTool = async (tool: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ tool: string; output: string }>('/api/workspace/tool', {
        method: 'POST',
        body: JSON.stringify({ tool, targetPath: selectedPath }),
      });
      setToolOutput(res.output);
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Tool execution rejected.');
    }
  };

  const goUp = () => {
    if (!dir) return;
    const parts = dir.split('/').filter(Boolean);
    parts.pop();
    loadDir(parts.join('/'));
  };

  return (
    <div className="space-y-6">
      <div className="border border-[#23262E] bg-[#101114] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-[#8C8E96]">
          Sandboxed Root: <span className="font-mono text-[#EAE7E0]">machina_workspace/{dir}</span> · Arbitrary shell execution disabled · Deletions require Level 3 Founder approval
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'workspace_stats', label: 'Workspace Stats' },
            { id: 'docs_index', label: 'Index Docs' },
            { id: 'validate_json', label: 'Validate JSON' },
            { id: 'hash_file', label: 'SHA-256 Hash' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => runTool(t.id)}
              className="px-3 py-1.5 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Terminal className="w-3 h-3 text-[#C5A059]" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 border border-[#C5A059]/40 bg-[#C5A059]/10 text-xs text-[#EAE7E0]">{notice}</div>
      )}
      {error && (
        <div className="px-4 py-2.5 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#23262E] bg-[#101114] min-h-[540px]">
        {/* File Explorer */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#23262E] flex flex-col">
          <div className="px-4 py-3 border-b border-[#23262E] flex items-center justify-between text-xs">
            <span className="font-medium text-[#EAE7E0]">Workspace Files</span>
            {dir && (
              <button onClick={goUp} className="text-[#C5A059] hover:text-[#DFC080] cursor-pointer">
                Parent Dir
              </button>
            )}
          </div>
          <div className="divide-y divide-[#23262E] flex-1 overflow-y-auto max-h-[420px]">
            {entries.map((entry) => (
              <button
                key={entry.path}
                onClick={() => (entry.isDirectory ? loadDir(entry.path) : openFile(entry.path))}
                className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                  selectedPath === entry.path ? 'bg-[#181B22] text-[#C5A059]' : 'text-[#C8C5BD] hover:bg-[#14161B]'
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  {entry.isDirectory ? (
                    <Folder className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-[#8C8E96] shrink-0" />
                  )}
                  <span className="truncate">{entry.name}</span>
                </span>
                {!entry.isDirectory && (
                  <span className="font-mono tabular-nums text-[11px] text-[#8C8E96] shrink-0">
                    {entry.size} B
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="p-3 border-t border-[#23262E] space-y-2">
            <input
              value={newPath}
              onChange={(e) => {
                setNewPath(e.target.value);
                if (e.target.value) setSelectedPath('');
              }}
              placeholder="New file path (e.g. notes/plan.md)"
              className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-1.5 text-xs text-[#EAE7E0]"
            />
          </div>
        </aside>

        {/* File Viewer / Editor */}
        <div className="lg:col-span-8 flex flex-col">
          <div className="px-5 py-3 border-b border-[#23262E] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-[#EAE7E0] truncate">
              {selectedPath || newPath || 'Select a file or enter a new relative path'}
              {fileSha && <span className="text-[#8C8E96] ml-3">sha256:{fileSha}</span>}
            </div>
            <div className="flex items-center gap-2">
              {selectedPath && (
                <button
                  onClick={handleQueueDelete}
                  className="px-3 py-1.5 border border-red-500/40 text-xs text-red-300 hover:bg-red-950/40 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Request Delete (L3)
                </button>
              )}
              <button
                onClick={handleSave}
                disabled={!selectedPath && !newPath.trim()}
                className="px-3.5 py-1.5 bg-[#C5A059] text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save File
              </button>
            </div>
          </div>

          <textarea
            value={fileContent}
            onChange={(e) => setFileContent(e.target.value)}
            placeholder="Select a file from the left panel to inspect or edit..."
            className="flex-1 w-full bg-[#09090B] p-5 font-mono text-xs text-[#DCD9D0] leading-relaxed focus:outline-none min-h-[340px] resize-none"
          />

          {toolOutput && (
            <div className="border-t border-[#23262E] bg-[#0C0D10] p-4">
              <div className="text-[11px] font-mono text-[#38BDF8] mb-1.5">Allowlisted Tool Output</div>
              <pre className="text-xs font-mono text-[#EAE7E0] whitespace-pre-wrap">{toolOutput}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

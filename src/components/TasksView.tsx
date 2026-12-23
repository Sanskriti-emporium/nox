import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { AcceptanceStatus, TaskItem } from '../types/machina.ts';
import { Plus, Trash2 } from 'lucide-react';

const STATUSES: AcceptanceStatus[] = [
  'NOT STARTED',
  'IN DEVELOPMENT',
  'IMPLEMENTED',
  'TESTING',
  'PASSED',
  'FAILED',
  'BLOCKED',
];

export function TasksView({ onRefreshOverview }: { onRefreshOverview: () => void }) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [filter, setFilter] = useState<AcceptanceStatus | 'ALL'>('ALL');
  const [title, setTitle] = useState('');
  const [milestone, setMilestone] = useState('M12');
  const [priority, setPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('medium');

  const load = async () => {
    const data = await apiFetch<{ tasks: TaskItem[] }>('/api/tasks');
    setTasks(data.tasks);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await apiFetch('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({ title, milestone, priority }),
    });
    setTitle('');
    await load();
    onRefreshOverview();
  };

  const updateStatus = async (id: string, status: AcceptanceStatus) => {
    await apiFetch(`/api/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
    onRefreshOverview();
  };

  const removeTask = async (id: string) => {
    await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
    await load();
    onRefreshOverview();
  };

  const visible = filter === 'ALL' ? tasks : tasks.filter((t) => t.status === filter);

  return (
    <div className="space-y-6">
      <form onSubmit={handleCreate} className="border border-[#23262E] bg-[#101114] p-5 flex flex-wrap items-center gap-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add milestone task or acceptance criterion..."
          className="flex-1 min-w-[240px] bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0]"
        />
        <input
          value={milestone}
          onChange={(e) => setMilestone(e.target.value)}
          className="w-20 bg-[#09090B] border border-[#2A2E38] px-2.5 py-2 text-xs font-mono text-[#EAE7E0]"
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as 'critical' | 'high' | 'medium' | 'low')}
          className="bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0]"
        >
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <button
          type="submit"
          className="px-4 py-2 bg-[#C5A059] text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Task
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-1 border-b border-[#23262E] pb-3">
        <button
          onClick={() => setFilter('ALL')}
          className={`px-3 py-1.5 text-xs cursor-pointer ${
            filter === 'ALL' ? 'bg-[#1F232C] text-[#C5A059]' : 'text-[#8C8E96] hover:text-[#EAE7E0]'
          }`}
        >
          All ({tasks.length})
        </button>
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
              filter === s ? 'bg-[#1F232C] text-[#C5A059]' : 'text-[#8C8E96] hover:text-[#EAE7E0]'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="border border-[#23262E] bg-[#101114] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#23262E] text-[#8C8E96]">
            <tr>
              <th className="py-2.5 px-6 font-medium">Milestone & Task</th>
              <th className="py-2.5 px-4 font-medium">Priority</th>
              <th className="py-2.5 px-4 font-medium">Level</th>
              <th className="py-2.5 px-4 font-medium">Acceptance Status</th>
              <th className="py-2.5 px-6 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#23262E]">
            {visible.map((t) => (
              <tr key={t.id} className="hover:bg-[#15171C]">
                <td className="py-3.5 px-6">
                  <div className="text-[#EAE7E0] font-medium">{t.title}</div>
                  {t.evidence && <div className="text-[11px] text-[#8C8E96] mt-0.5">{t.evidence}</div>}
                </td>
                <td className="py-3.5 px-4 font-mono text-[11px] text-[#A3A5AD]">{t.priority}</td>
                <td className="py-3.5 px-4 font-mono tabular-nums text-[#8C8E96]">L{t.permissionLevel}</td>
                <td className="py-3.5 px-4">
                  <select
                    value={t.status}
                    onChange={(e) => updateStatus(t.id, e.target.value as AcceptanceStatus)}
                    className="bg-[#09090B] border border-[#2A2E38] px-2.5 py-1 text-[11px] font-mono text-[#EAE7E0]"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </td>
                <td className="py-3.5 px-6 text-right">
                  <button
                    onClick={() => removeTask(t.id)}
                    className="text-[#8C8E96] hover:text-red-400 cursor-pointer"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-3.5 h-3.5 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

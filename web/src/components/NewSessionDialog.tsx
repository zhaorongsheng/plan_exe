import { useState } from 'react';
import { api } from '../api';

interface Props {
  projectId: number;
  onCreated: () => void;
  onClose: () => void;
}

const MODES: { value: string; label: string; base: string }[] = [
  { value: 'default', label: '普通模式', base: 'claude' },
  { value: 'skip-permissions', label: '跳过权限确认', base: 'claude --dangerously-skip-permissions' },
  { value: 'custom', label: '自定义参数', base: 'claude' },
];

export function NewSessionDialog({ projectId, onCreated, onClose }: Props) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState('default');
  const [extraArgs, setExtraArgs] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const base = MODES.find((m) => m.value === mode)?.base ?? 'claude';
  const preview = extraArgs.trim() ? `${base} ${extraArgs.trim()}` : base;

  const submit = async () => {
    setError('');
    setSubmitting(true);
    try {
      await api.createSession(projectId, name.trim(), mode, extraArgs.trim());
      onCreated();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">新增会话</div>

        <label className="field">
          <span>会话名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：修复登录 bug" />
        </label>

        <label className="field">
          <span>启动模式</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>额外参数（可选）</span>
          <input
            value={extraArgs}
            onChange={(e) => setExtraArgs(e.target.value)}
            placeholder="如：--model claude-opus-4-8"
          />
        </label>

        <div className="preview">
          <span>最终命令</span>
          <code>{preview}</code>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button className="btn-secondary" onClick={onClose}>
            取消
          </button>
          <button className="btn-primary" onClick={submit} disabled={!name || submitting}>
            创建
          </button>
        </div>
      </div>
    </div>
  );
}

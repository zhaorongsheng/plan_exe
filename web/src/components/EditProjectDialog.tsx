import { useState } from 'react';
import { api, type Project } from '../api';
import { TagEditor } from './TagEditor';

interface Props {
  project: Project;
  onSaved: () => void;
  onClose: () => void;
}

/** 编辑项目：改名 + 管理标签。 */
export function EditProjectDialog({ project, onSaved, onClose }: Props) {
  const [name, setName] = useState(project.name);
  const [tags, setTags] = useState<string[]>(project.tags.map((t) => t.name));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError('');
    setSaving(true);
    try {
      await api.updateProject(project.id, { name: name.trim(), tags });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">编辑项目</div>

        <label className="field">
          <span>项目名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>

        <label className="field">
          <span>标签</span>
          <TagEditor value={tags} onChange={setTags} />
        </label>

        <div className="field">
          <span>路径（不可改）</span>
          <code className="readonly-path">{project.path}</code>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="modal-actions">
          <button className="btn-secondary" onClick={onClose}>
            取消
          </button>
          <button className="btn-primary" onClick={submit} disabled={!name.trim() || saving}>
            保存
          </button>
        </div>
      </div>
    </div>
  );
}

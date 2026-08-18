import { useCallback, useEffect, useState } from 'react';
import { api, type DirListing } from '../api';

interface Props {
  initialPath?: string;
  onPick: (path: string) => void;
  onClose: () => void;
}

/** 目录选择弹窗：浏览后端文件系统，选中一个目录作为项目路径。 */
export function DirPicker({ initialPath, onPick, onClose }: Props) {
  const [listing, setListing] = useState<DirListing | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showHidden, setShowHidden] = useState(false);

  const load = useCallback(
    async (path?: string, hidden = showHidden) => {
      setLoading(true);
      setError('');
      try {
        const data = await api.listDir(path, hidden);
        setListing(data);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [showHidden],
  );

  useEffect(() => {
    load(initialPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPath]);

  const cur = listing?.path ?? '';

  const toggleHidden = () => {
    const next = !showHidden;
    setShowHidden(next);
    load(cur, next);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal dir-picker" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">选择目录</div>

        <div className="dir-toolbar">
          <button
            className="btn-mini"
            disabled={!listing?.parent}
            onClick={() => listing?.parent && load(listing.parent)}
            title="上级目录"
          >
            ↑ 上级
          </button>
          <input
            className="dir-path-input"
            value={cur}
            onChange={(e) => setListing((l) => (l ? { ...l, path: e.target.value } : l))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') load(cur);
            }}
            placeholder="输入路径后回车"
          />
          <button className="btn-mini" onClick={() => load(cur)}>
            前往
          </button>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="dir-body">
          <div className="dir-places">
            <div className="dir-places-title">常用位置</div>
            {listing?.places.map((p) => (
              <div
                key={p.path}
                className={`dir-place ${cur === p.path ? 'active' : ''}`}
                onClick={() => load(p.path)}
                title={p.path}
              >
                {p.name}
              </div>
            ))}
          </div>

          <div className="dir-list">
            {loading && <div className="empty">加载中…</div>}
            {!loading && listing?.entries.length === 0 && (
              <div className="empty">该目录下没有子目录</div>
            )}
            {!loading &&
              listing?.entries.map((d) => (
                <div
                  key={d.path}
                  className="dir-item"
                  onDoubleClick={() => load(d.path)}
                  onClick={() => setListing((l) => (l ? { ...l, path: d.path } : l))}
                  title="单击选中 · 双击进入"
                >
                  <span className="dir-icon">📁</span>
                  <span className="dir-name">{d.name}</span>
                </div>
              ))}
          </div>
        </div>

        <div className="dir-footer-row">
          <label className="dir-hidden-toggle">
            <input type="checkbox" checked={showHidden} onChange={toggleHidden} />
            显示隐藏目录
          </label>
          <div className="dir-current">
            当前：<code>{cur}</code>
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn-secondary" onClick={onClose}>
            取消
          </button>
          <button className="btn-primary" onClick={() => onPick(cur)} disabled={!cur}>
            选择此目录
          </button>
        </div>
      </div>
    </div>
  );
}

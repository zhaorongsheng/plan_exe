import { useCallback, useEffect, useState } from 'react';
import { api, type FileListing, type Project } from '../api';

interface Props {
  project: Project;
  onClose: () => void;
}

function formatSize(n: number | null): string {
  if (n == null) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** 项目文件预览弹窗：浏览项目目录，点击文件可复制其绝对路径。 */
export function FilePreviewDialog({ project, onClose }: Props) {
  const [listing, setListing] = useState<FileListing | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async (path?: string) => {
    setLoading(true);
    setError('');
    try {
      setListing(await api.browseDir(path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(project.path);
  }, [project.path, load]);

  const copy = async (path: string) => {
    try {
      await navigator.clipboard.writeText(path);
      setCopied(path);
      setTimeout(() => setCopied((c) => (c === path ? null : c)), 1500);
    } catch {
      // 兜底：降级为选中文本
      window.prompt('复制路径', path);
    }
  };

  const cur = listing?.path ?? project.path;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal file-preview" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">预览 · {project.name}</div>

        <div className="fp-toolbar">
          <button
            className="btn-mini"
            disabled={!listing?.parent}
            onClick={() => listing?.parent && load(listing.parent)}
          >
            ↑ 上级
          </button>
          <input
            className="fp-path"
            value={cur}
            readOnly
            onDoubleClick={(e) => (e.target as HTMLInputElement).select()}
            title="双击全选"
          />
        </div>

        {error && <div className="error">{error}</div>}

        <div className="fp-list">
          {loading && <div className="empty">加载中…</div>}
          {!loading && listing?.entries.length === 0 && (
            <div className="empty">目录为空</div>
          )}
          {!loading &&
            listing?.entries.map((d) => (
              <div
                key={d.path}
                className={`fp-item ${copied === d.path ? 'fp-copied' : ''}`}
                title={d.isDir ? '双击进入目录' : '点击复制路径'}
                onDoubleClick={() => d.isDir && load(d.path)}
                onClick={() => !d.isDir && copy(d.path)}
              >
                <span className="fp-icon">{d.isDir ? '📁' : '📄'}</span>
                <span className="fp-name">{d.name}</span>
                {!d.isDir && <span className="fp-size">{formatSize(d.size)}</span>}
                {copied === d.path && <span className="fp-copied-flag">✓ 已复制</span>}
                <button
                  className="btn-mini fp-copy"
                  onClick={(e) => {
                    e.stopPropagation();
                    copy(d.path);
                  }}
                >
                  ⧉ 复制路径
                </button>
              </div>
            ))}
        </div>

        <div className="modal-actions">
          <span className="fp-hint">双击目录进入 · 点击文件或「复制路径」复制绝对路径</span>
          <button className="btn-secondary" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

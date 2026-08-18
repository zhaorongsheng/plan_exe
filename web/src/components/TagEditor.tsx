import { useEffect, useState } from 'react';
import { api, type Tag } from '../api';

interface Props {
  value: string[];
  onChange: (tags: string[]) => void;
}

/** 标签编辑器：输入回车添加，点已有标签快速加入，× 移除。颜色由已存在标签决定。 */
export function TagEditor({ value, onChange }: Props) {
  const [input, setInput] = useState('');
  const [known, setKnown] = useState<Tag[]>([]);

  useEffect(() => {
    api.listTags().then(setKnown).catch(() => {});
  }, []);

  const colorOf = (name: string): string | undefined =>
    known.find((t) => t.name === name)?.color;

  const add = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    if (!value.includes(t)) onChange([...value, t]);
    setInput('');
  };

  const remove = (t: string) => onChange(value.filter((x) => x !== t));

  const suggestions = known.filter(
    (t) => !value.includes(t.name) && (!input || t.name.includes(input.trim())),
  );

  return (
    <div className="tag-editor">
      <div className="tag-chips">
        {value.map((t) => {
          const c = colorOf(t) ?? '#6b7280';
          return (
            <span key={t} className="tag-chip" style={{ background: c }}>
              {t}
              <button className="tag-chip-x" onClick={() => remove(t)} title="移除">
                ×
              </button>
            </span>
          );
        })}
        <input
          className="tag-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(input);
            } else if (e.key === 'Backspace' && !input && value.length) {
              remove(value[value.length - 1]);
            }
          }}
          placeholder={value.length ? '' : '输入标签后回车…'}
        />
      </div>
      {suggestions.length > 0 && (
        <div className="tag-suggest">
          {suggestions.slice(0, 8).map((t) => (
            <span
              key={t.id}
              className="tag-suggest-item"
              style={{ borderColor: t.color, color: t.color }}
              onClick={() => add(t.name)}
            >
              {t.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

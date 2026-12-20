"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { RequireRole } from "@/components/AppShell";
import Page, { SMALL_BUTTON } from "@/components/Page";
import { getLayerVersions, getSemanticLayer, restoreLayer, saveSemanticLayer, suggestDescriptions } from "@/lib/api";
import { ROLE_LABEL, type Role, type SemanticLayer, type SemanticTable } from "@/lib/types";
import { useAction, useLoad } from "@/lib/use-load";

const TIME = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const FIELD = "well w-full rounded-2xl px-3.5 py-2 text-sm";

function Section({ title, i, children }: { title: string; i: number; children: ReactNode }) {
  return (
    <section className="frost step rounded-3xl p-5" style={{ "--i": i } as CSSProperties}>
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Một bảng: xem, hoặc sửa mô tả và từ khóa. Kiểu cột, khóa ngoại, quyền và cờ dữ liệu cá nhân không sửa ở đây. */
function TableEditor({ name, table, change }: { name: string; table: SemanticTable; change: (t: SemanticTable) => void }) {
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const columns = table.columns ?? {};

  const suggest = () =>
    run(async () => {
      const { suggestion, model } = await suggestDescriptions(name);
      change({
        ...table,
        description: suggestion.description || table.description,
        tu_khoa: suggestion.tu_khoa.length ? suggestion.tu_khoa : table.tu_khoa,
        columns: Object.fromEntries(Object.entries(columns).map(([c, s]) => [c, { ...s, description: suggestion.columns[c] ?? s.description }])),
      });
      setEditing(true);
      setNote(`Đề xuất của ${model}. Đọc lại rồi bấm Lưu ở cuối trang; chưa lưu thì AI chưa dùng.`);
    });

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono font-semibold text-accent">{name}</h3>
        <div className="flex gap-2">
          <button disabled={busy} onClick={suggest} className={SMALL_BUTTON}>
            {busy ? "AI đang viết..." : "AI đề xuất mô tả"}
          </button>
          <button onClick={() => setEditing(!editing)} aria-expanded={editing} className={SMALL_BUTTON}>
            {editing ? "Thu lại" : "Sửa"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
      {note && <p className="mt-1 text-sm text-warn">{note}</p>}
      {editing ? (
        <div className="my-3 space-y-2.5">
          <label className="block text-sm text-muted">
            Mô tả bảng
            <textarea rows={2} value={table.description ?? ""} onChange={(e) => change({ ...table, description: e.target.value })} className={`${FIELD} mt-1 text-ink`} />
          </label>
          <label className="block text-sm text-muted">
            Từ người dùng hay nói (cách nhau bằng dấu phẩy)
            <input
              key={(table.tu_khoa ?? []).join()}
              defaultValue={(table.tu_khoa ?? []).join(", ")}
              onBlur={(e) =>
                change({
                  ...table,
                  tu_khoa: e.target.value
                    .split(",")
                    .map((w) => w.trim())
                    .filter(Boolean),
                })
              }
              className={`${FIELD} mt-1 text-ink`}
            />
          </label>
        </div>
      ) : (
        table.description && <p className="mb-2 text-sm text-muted">{table.description}</p>
      )}
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-sm">
          <thead className="bg-solid text-left">
            <tr>
              {["Cột", "Kiểu", "Mô tả", "Khóa ngoại", "Dữ liệu cá nhân"].map((h) => (
                <th key={h} className="px-4 py-2 font-semibold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(columns).map(([col, c]) => (
              <tr key={col} className="border-t border-line">
                <td className="px-4 py-2 font-mono whitespace-nowrap">{col}</td>
                <td className="px-4 py-2 text-muted">{c.type ?? "—"}</td>
                <td className="min-w-64 px-4 py-2">
                  {editing ? (
                    <input
                      value={c.description ?? ""}
                      aria-label={`Mô tả cột ${col}`}
                      onChange={(e) => change({ ...table, columns: { ...columns, [col]: { ...c, description: e.target.value } } })}
                      className={FIELD}
                    />
                  ) : (
                    c.description || <span className="text-muted">Chưa có mô tả</span>
                  )}
                </td>
                <td className="px-4 py-2 font-mono text-muted whitespace-nowrap">{c.fk ?? "—"}</td>
                <td className="px-4 py-2">{c.pii ? <span className="font-semibold text-warn">Có</span> : <span className="text-muted">Không</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Versions({ current, done }: { current: number; done: () => void }) {
  const { data, error } = useLoad(getLayerVersions);
  const action = useAction();
  const restore = async (id: number) => {
    if (await action.run(() => restoreLayer(id))) done();
  };
  return (
    <Section title="Lịch sử phiên bản" i={7}>
      {(error ?? action.error) && (
        <p role="alert" className="mb-3 text-sm text-danger">
          {error ?? action.error}
        </p>
      )}
      <ul className="space-y-2 text-sm">
        {[...(data?.versions ?? []), { id: 0, note: "Nội dung trong file của dự án", author: null, created_at: null }].map((v) => (
          <li key={v.id} className="flex min-h-10 flex-wrap items-center gap-3">
            <span className="w-28 font-semibold">{v.id ? `Phiên bản ${v.id}` : "Bản gốc"}</span>
            <span className="flex-1 text-muted">{[v.note, v.author, v.created_at && TIME.format(new Date(v.created_at))].filter(Boolean).join(", ")}</span>
            {v.id === current ? (
              <span className="text-accent">Đang dùng</span>
            ) : (
              <button disabled={action.busy} onClick={() => restore(v.id)} className={SMALL_BUTTON}>
                Khôi phục
              </button>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

const setAt = <T,>(list: T[], i: number, value: T) => list.map((x, k) => (k === i ? value : x));

function Editor({ layer, reload }: { layer: SemanticLayer; reload: () => void }) {
  const [all, setAll] = useState(layer.tables ?? {});
  const [synonyms, setSynonyms] = useState(() => Object.entries(layer.synonyms ?? {}));
  const [metrics, setMetrics] = useState(() => Object.entries(layer.metrics ?? {}));
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();

  const changed =
    JSON.stringify([all, synonyms, metrics]) !==
    JSON.stringify([layer.tables ?? {}, Object.entries(layer.synonyms ?? {}), Object.entries(layer.metrics ?? {})]);

  const tables = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(all).filter(
      ([name, t]) => !q || name.includes(q) || (t.description ?? "").toLowerCase().includes(q) || Object.keys(t.columns ?? {}).some((c) => c.includes(q)),
    );
  }, [all, query]);

  async function save() {
    const body = {
      base_version: layer.version ?? 0,
      note: note.trim(),
      metrics: Object.fromEntries(metrics),
      synonyms: Object.fromEntries(synonyms),
      tables: Object.fromEntries(
        Object.entries(all).map(([name, t]) => [
          name,
          {
            description: t.description,
            tu_khoa: t.tu_khoa,
            columns: Object.fromEntries(Object.entries(t.columns ?? {}).map(([c, s]) => [c, s.description ?? ""])),
          },
        ]),
      ),
    };
    if (await run(() => saveSemanticLayer(body))) reload();
  }

  return (
    <>
      <Section title={`Bảng và view (${Object.keys(all).length})`} i={3}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm bảng hoặc cột"
          placeholder="Tìm bảng hoặc cột"
          className="well mb-4 w-full rounded-full px-5 py-2.5 sm:max-w-xs"
        />
        <div className="space-y-6">
          {tables.map(([name, t]) => (
            <TableEditor key={name} name={name} table={t} change={(v) => setAll((d) => ({ ...d, [name]: v }))} />
          ))}
          {tables.length === 0 && <p className="text-muted">Không có bảng nào khớp.</p>}
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Chỉ số" i={4}>
          <ul className="space-y-5">
            {metrics.map(([name, m], i) => (
              <li key={i} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    value={name}
                    aria-label="Tên chỉ số"
                    placeholder="ten_chi_so"
                    onChange={(e) => setMetrics(setAt(metrics, i, [e.target.value, m]))}
                    className={`${FIELD} font-mono`}
                  />
                  <button onClick={() => setMetrics(metrics.filter((_, k) => k !== i))} aria-label={`Xóa chỉ số ${name}`} className={SMALL_BUTTON}>
                    Xóa
                  </button>
                </div>
                <input
                  value={m.description ?? ""}
                  aria-label={`Ý nghĩa ${name}`}
                  placeholder="Ý nghĩa"
                  onChange={(e) => setMetrics(setAt(metrics, i, [name, { ...m, description: e.target.value }]))}
                  className={FIELD}
                />
                <textarea
                  value={m.sql ?? ""}
                  aria-label={`Công thức ${name}`}
                  placeholder="Công thức SQL"
                  rows={2}
                  spellCheck={false}
                  onChange={(e) => setMetrics(setAt(metrics, i, [name, { ...m, sql: e.target.value }]))}
                  className={`${FIELD} font-mono`}
                />
              </li>
            ))}
          </ul>
          <button onClick={() => setMetrics([...metrics, ["", {}]])} className={`${SMALL_BUTTON} mt-4`}>
            Thêm chỉ số
          </button>
        </Section>
        <Section title="Từ đồng nghĩa" i={5}>
          <ul className="space-y-2">
            {synonyms.map(([term, meaning], i) => (
              <li key={i} className="flex gap-2">
                <input
                  value={term}
                  aria-label="Từ"
                  placeholder="Từ"
                  onChange={(e) => setSynonyms(setAt(synonyms, i, [e.target.value, meaning]))}
                  className={`${FIELD} max-w-40`}
                />
                <input
                  value={meaning}
                  aria-label={`Nghĩa của ${term}`}
                  placeholder="Nghĩa"
                  onChange={(e) => setSynonyms(setAt(synonyms, i, [term, e.target.value]))}
                  className={FIELD}
                />
                <button onClick={() => setSynonyms(synonyms.filter((_, k) => k !== i))} aria-label={`Xóa từ ${term}`} className={SMALL_BUTTON}>
                  Xóa
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => setSynonyms([...synonyms, ["", ""]])} className={`${SMALL_BUTTON} mt-4`}>
            Thêm từ
          </button>
        </Section>
      </div>

      <Section title="Quyền theo vai trò" i={6}>
        <p className="mb-3 text-sm text-muted">Chỉ xem. Quyền nằm trong file của dự án và phải đổi cùng luật phân quyền của CSDL.</p>
        <dl className="space-y-3 text-sm">
          {Object.entries(layer.roles ?? {}).map(([role, r]) => (
            <div key={role} className="flex flex-wrap items-baseline gap-2">
              <dt className="w-32 shrink-0 font-semibold">{ROLE_LABEL[role as Role] ?? role}</dt>
              <dd className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {r.tables === "*" ? (
                  <span className="text-muted">Mọi bảng</span>
                ) : (
                  [...r.tables, ...(r.can_duyet ?? []).map((t) => `${t} (cần duyệt)`)].map((t) => (
                    <span key={t} className="rounded-full bg-white/5 px-2.5 py-0.5 font-mono text-xs ring-1 ring-line">
                      {t}
                    </span>
                  ))
                )}
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Versions current={layer.version ?? 0} done={reload} />

      {changed && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-solid p-4">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            aria-label="Ghi chú thay đổi"
            placeholder="Ghi chú: đã đổi gì"
            className="well min-w-0 flex-1 basis-56 rounded-full px-4 py-2.5 text-sm"
          />
          <button
            disabled={busy}
            onClick={() => {
              setAll(layer.tables ?? {});
              setSynonyms(Object.entries(layer.synonyms ?? {}));
              setMetrics(Object.entries(layer.metrics ?? {}));
            }}
            className={SMALL_BUTTON}
          >
            Bỏ thay đổi
          </button>
          <button disabled={busy} onClick={save} className={`${SMALL_BUTTON} btn-primary`}>
            Lưu phiên bản mới
          </button>
          {error && (
            <p role="alert" className="basis-full text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </>
  );
}

function Semantic() {
  const { data, error, reload } = useLoad(getSemanticLayer);
  return (
    <Page
      title="Semantic Layer"
      lead="Cách AI hiểu dữ liệu. Sửa mô tả, từ khóa, chỉ số và từ đồng nghĩa ở đây; lưu xong AI dùng ngay, và luôn quay lại bản cũ được."
      error={error}
      retry={reload}
      loading={!data}
    >
      {data && <Editor key={data.version ?? 0} layer={data} reload={reload} />}
    </Page>
  );
}

export default function AdminSemanticPage() {
  return (
    <RequireRole roles={["admin"]}>
      <Semantic />
    </RequireRole>
  );
}

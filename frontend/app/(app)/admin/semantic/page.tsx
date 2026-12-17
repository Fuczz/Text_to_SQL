"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { RequireRole } from "@/components/AppShell";
import { getSemanticLayer } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ROLE_LABEL, type Role, type SemanticLayer } from "@/lib/types";

function Section({ title, i, children }: { title: string; i: number; children: React.ReactNode }) {
  return (
    <section className="frost step rounded-3xl p-5" style={{ "--i": i } as CSSProperties}>
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Semantic() {
  const { errorText } = useSession();
  const [layer, setLayer] = useState<SemanticLayer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    getSemanticLayer()
      .then((data) => !cancelled && setLayer(data))
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [errorText, attempt]);

  const tables = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(layer?.tables ?? {}).filter(
      ([name, t]) => !q || name.includes(q) || (t.description ?? "").toLowerCase().includes(q) || Object.keys(t.columns ?? {}).some((c) => c.includes(q)),
    );
  }, [layer, query]);

  return (
    <main className="mx-auto max-w-6xl px-3 pb-16 pt-8 sm:px-4">
      <h1 className="step text-3xl font-semibold tracking-tight">Semantic Layer</h1>
      <p className="step mt-1 max-w-3xl text-muted" style={{ "--i": 2 } as CSSProperties}>
        Cách AI hiểu dữ liệu: mô tả bảng và cột, chỉ số, từ đồng nghĩa và quyền theo vai trò. Hiện chỉ xem được; chỉnh sửa cần API{" "}
        <code>PUT /semantic-layer</code> có lưu phiên bản (đang chờ backend).
      </p>

      {error && (
        <div className="frost rise mt-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl px-5 py-4">
          <p role="alert" className="text-danger">
            Không tải được Semantic Layer: {error}
          </p>
          <button onClick={() => setAttempt((n) => n + 1)} className="btn rounded-full px-4 py-2 text-sm font-semibold">
            Thử lại
          </button>
        </div>
      )}
      {!layer && !error && (
        <div className="frost mt-6 space-y-3 rounded-3xl p-5" aria-label="Đang tải">
          <div className="skeleton w-1/3" />
          <div className="skeleton w-2/3" />
          <div className="skeleton w-1/2" />
        </div>
      )}

      {layer && (
        <div className="mt-6 space-y-4">
          <Section title={`Bảng và view (${Object.keys(layer.tables ?? {}).length})`} i={3}>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Tìm bảng hoặc cột"
              placeholder="Tìm bảng hoặc cột"
              className="well mb-4 w-full rounded-full px-5 py-2.5 sm:max-w-xs"
            />
            <div className="space-y-5">
              {tables.map(([name, t]) => (
                <div key={name}>
                  <h3 className="font-mono font-semibold text-accent">{name}</h3>
                  {t.description && <p className="mb-2 text-sm text-muted">{t.description}</p>}
                  <div className="overflow-x-auto rounded-2xl border border-line">
                    <table className="w-full text-sm">
                      <thead className="bg-solid text-left">
                        <tr>
                          <th className="px-4 py-2 font-semibold">Cột</th>
                          <th className="px-4 py-2 font-semibold">Kiểu</th>
                          <th className="px-4 py-2 font-semibold">Mô tả</th>
                          <th className="px-4 py-2 font-semibold whitespace-nowrap">Khóa ngoại</th>
                          <th className="px-4 py-2 font-semibold whitespace-nowrap">Dữ liệu cá nhân</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(t.columns ?? {}).map(([col, c]) => (
                          <tr key={col} className="border-t border-line">
                            <td className="px-4 py-2 font-mono whitespace-nowrap">{col}</td>
                            <td className="px-4 py-2 text-muted">{c.type ?? "—"}</td>
                            <td className="min-w-56 px-4 py-2">{c.description ?? <span className="text-muted">Chưa có mô tả</span>}</td>
                            <td className="px-4 py-2 font-mono text-muted whitespace-nowrap">{c.fk ?? "—"}</td>
                            <td className="px-4 py-2">{c.pii ? <span className="font-semibold text-warn">Có</span> : <span className="text-muted">Không</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
              {tables.length === 0 && <p className="text-muted">Không có bảng nào khớp.</p>}
            </div>
          </Section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Chỉ số" i={4}>
              <dl className="space-y-4">
                {Object.entries(layer.metrics ?? {}).map(([name, m]) => (
                  <div key={name}>
                    <dt className="font-mono font-semibold text-accent">{name}</dt>
                    <dd className="text-sm">{m.description}</dd>
                    {m.sql && <dd className="mt-1.5 overflow-x-auto rounded-xl bg-[#071c25] px-3 py-2 font-mono text-xs text-[#d9eef5]">{m.sql}</dd>}
                  </div>
                ))}
              </dl>
            </Section>
            <Section title="Từ đồng nghĩa" i={5}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                {Object.entries(layer.synonyms ?? {}).map(([term, meaning]) => (
                  <div key={term} className="contents">
                    <dt className="font-semibold whitespace-nowrap">&ldquo;{term}&rdquo;</dt>
                    <dd className="text-muted">{meaning}</dd>
                  </div>
                ))}
              </dl>
            </Section>
          </div>

          <Section title="Quyền theo vai trò" i={6}>
            <dl className="space-y-3 text-sm">
              {Object.entries(layer.roles ?? {}).map(([role, r]) => (
                <div key={role} className="flex flex-wrap items-baseline gap-2">
                  <dt className="w-32 shrink-0 font-semibold">{ROLE_LABEL[role as Role] ?? role}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {r.tables === "*" ? (
                      <span className="text-muted">Mọi bảng</span>
                    ) : (
                      r.tables.map((t) => (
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
        </div>
      )}
    </main>
  );
}

export default function AdminSemanticPage() {
  return (
    <RequireRole roles={["admin"]}>
      <Semantic />
    </RequireRole>
  );
}

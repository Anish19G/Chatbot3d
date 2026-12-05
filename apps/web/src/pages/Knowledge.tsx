import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { api, type KnowledgeDoc } from "../lib/api";
import { Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Textarea, cx, timeAgo } from "../components/ui";

export function KnowledgePage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<KnowledgeDoc | "new" | null>(null);
  const { data } = useQuery({ queryKey: ["knowledge"], queryFn: () => api<KnowledgeDoc[]>("/api/knowledge") });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/knowledge/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["knowledge"] }),
  });

  const reindex = useMutation({
    mutationFn: () => api<{ documents: number }>("/api/knowledge/reindex", { method: "POST" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["knowledge"] }),
  });

  const open = async (d: KnowledgeDoc) => setEditing(await api<KnowledgeDoc>(`/api/knowledge/${d.id}`));

  return (
    <div className="mx-auto max-w-[1240px] p-6 lg:p-10">
      <PageHeader
        title="Knowledge"
        subtitle="What your AI knows. It answers questions about your business only from these documents."
        actions={
          <>
            {!!data?.length && (
              <Button
                variant="secondary"
                disabled={reindex.isPending}
                title="Rebuild search for every document. Use after adding or changing an AI key."
                onClick={() => reindex.mutate()}
              >
                <RefreshCw size={16} className={reindex.isPending ? "animate-spin" : undefined} />
                {reindex.isPending ? "Re-indexing…" : reindex.isSuccess ? "Re-indexed" : "Re-index all"}
              </Button>
            )}
            <Button onClick={() => setEditing("new")}><Plus size={16} /> Add document</Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          {data?.length ? (
            <ul>
              {data.map((d) => (
                <li key={d.id} className="flex items-center gap-3 border-b border-line px-5 py-4 last:border-0">
                  <FileText size={18} className="text-muted" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => open(d)}>
                    <p className="truncate font-semibold hover:underline">{d.title}</p>
                    <p className="text-xs text-muted">
                      <span className={cx(d.status === "ready" ? "text-emerald-700" : d.status === "failed" ? "text-red-700" : "text-amber-700")}>
                        {d.status}
                      </span>{" "}
                      · {d.chunkCount} passages · updated {timeAgo(d.updatedAt)}
                    </p>
                  </button>
                  <Button
                    variant="ghost"
                    aria-label={`Delete ${d.title}`}
                    onClick={() => confirmDelete(d.title) && remove.mutate(d.id)}
                  >
                    <Trash2 size={16} />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title="No documents yet"
              body="Add your FAQs, price list, policies and opening hours. Plain text is fine."
              action={<Button onClick={() => setEditing("new")}>Add your first document</Button>}
            />
          )}
        </Card>
        <SearchTester />
      </div>
      {editing && <DocEditor doc={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

// Native confirm() is fine for a destructive action in an internal dashboard.
const confirmDelete = (title: string) => window.confirm(`Delete "${title}"? The AI will stop using it.`);

function SearchTester() {
  const [q, setQ] = useState("");
  const search = useMutation({
    mutationFn: (query: string) =>
      api<{ title: string; content: string; similarity: number }[]>("/api/knowledge/search", { method: "POST", json: { query } }),
  });
  return (
    <Card className="self-start">
      <div className="p-5">
        <h2 className="font-bold">Test a question</h2>
        <p className="mt-1 text-sm text-muted">See which passages the AI would use to answer.</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim().length > 1) search.mutate(q.trim());
          }}
        >
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Is there parking?" aria-label="Question" />
          <Button type="submit" aria-label="Search"><Search size={16} /></Button>
        </form>
        <div className="mt-4 grid gap-3">
          {search.data?.map((h, i) => (
            <div key={i} className="rounded-xl bg-paper p-3 text-sm">
              <p className="mb-1 text-xs font-semibold text-muted">{h.title} · match {Math.round(h.similarity * 100)}%</p>
              <p className="whitespace-pre-wrap">{h.content.split("\n").slice(1).join("\n")}</p>
            </div>
          ))}
          {search.data?.length === 0 && <p className="text-sm text-muted">No matching passage. The AI would say it isn't sure.</p>}
        </div>
      </div>
    </Card>
  );
}

function DocEditor({ doc, onClose }: { doc: KnowledgeDoc | null; onClose: () => void }) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (body: { title: string; content: string }) =>
      api(doc ? `/api/knowledge/${doc.id}` : "/api/knowledge", { method: doc ? "PUT" : "POST", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["knowledge"] });
      onClose();
    },
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({ title: String(f.get("title")), content: String(f.get("content")) });
  };
  return (
    <Modal title={doc ? "Edit document" : "Add document"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Title">
          <Input name="title" required minLength={2} defaultValue={doc?.title} />
        </Field>
        <Field label="Content" hint="Separate topics with a blank line. Each topic becomes a searchable passage.">
          <Textarea name="content" required minLength={10} rows={14} defaultValue={doc?.content} />
        </Field>
        <ErrorText error={save.error} />
        <Button type="submit" disabled={save.isPending}>{save.isPending ? "Indexing…" : "Save and index"}</Button>
      </form>
    </Modal>
  );
}

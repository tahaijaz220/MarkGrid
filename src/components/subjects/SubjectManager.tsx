import { useState, useEffect } from "react";
import { BookOpen, Plus, Trash2, BookPlus } from "lucide-react";
import { apiClient } from "@/lib/apiClient.ts";
import { useAuth } from "@/contexts/AuthContext.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  syllabus_topics: string[];
}

export function SubjectManager() {
  const { user } = useAuth();
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [customCode, setCustomCode] = useState("");
  const [customName, setCustomName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchSubjects = async () => {
    if (!user) {
      setSubjects([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiClient.get<{ subjects: SubjectItem[] }>("/api/subjects");
      setSubjects(data.subjects || []);
    } catch (err) {
      console.error("Failed to load subjects:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubjects();
  }, [user]);

  const handleAddTemplates = async () => {
    if (!user) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ subjects: SubjectItem[] }>("/api/subjects/templates");
      setSubjects(res.subjects);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load templates");
    } finally {
      setCreating(false);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !customCode.trim() || !customName.trim()) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<{ subject: SubjectItem }>("/api/subjects", {
        code: customCode.trim(),
        name: customName.trim(),
        syllabus_topics: [],
      });
      setSubjects((prev) => [...prev, res.subject]);
      setCustomCode("");
      setCustomName("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create subject");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/api/subjects/${id}`);
      setSubjects((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      console.error("Failed to delete subject:", err);
    }
  };

  return (
    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
              Subject Manager
            </h3>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Manage your active Cambridge A-Level subjects or install official syllabus templates.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAddTemplates}
          disabled={creating || !user}
          className="gap-1.5 h-8 text-xs"
        >
          <BookPlus className="h-3.5 w-3.5 text-[var(--ink-secondary)]" strokeWidth={1.5} />
          1-Click Cambridge Templates (11 A-Level Subjects)
        </Button>
      </div>

      {!user ? (
        <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-center">
          <p className="text-xs text-[var(--ink-secondary)]">
            Sign in above to manage your subjects and past papers.
          </p>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : subjects.length === 0 ? (
        <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6 text-center">
          <p className="text-xs text-[var(--ink-secondary)]">
            No subjects active yet. Click the 1-Click Cambridge Templates button or add a custom code below.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {subjects.map((sub) => (
            <div
              key={sub.id}
              className="flex items-start justify-between rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 transition-colors hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{sub.code}</Badge>
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">
                    {sub.name}
                  </span>
                </div>
                {sub.syllabus_topics?.length > 0 && (
                  <p className="mt-1.5 text-[10px] text-[var(--ink-muted)] line-clamp-1">
                    {sub.syllabus_topics.slice(0, 3).join(", ")}
                    {sub.syllabus_topics.length > 3 ? "..." : ""}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleDelete(sub.id)}
                className="text-[var(--ink-muted)] hover:text-red-600 transition-colors p-1"
                title={`Delete subject ${sub.code}`}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Add Custom Subject Form */}
      {user && (
        <form onSubmit={handleAddCustom} className="pt-2 border-t border-[var(--border-hairline)]">
          <span className="text-[11px] font-medium text-[var(--ink-secondary)]">
            Add Custom Subject
          </span>
          <div className="mt-2 flex flex-col sm:flex-row gap-2">
            <Input
              placeholder="Code (e.g. 9706)"
              value={customCode}
              onChange={(e) => setCustomCode(e.target.value)}
              className="sm:w-32"
            />
            <Input
              placeholder="Subject Name (e.g. Accounting)"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="flex-1"
            />
            <Button
              type="submit"
              variant="default"
              size="sm"
              disabled={creating || !customCode.trim() || !customName.trim()}
              className="gap-1 h-9"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              Add
            </Button>
          </div>
          {errorMsg && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400 font-medium">
              {errorMsg}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

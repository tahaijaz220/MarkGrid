import { useState, useEffect, useRef } from "react";
import katex from "katex";
import { Eye, Code, Check } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";

interface TypedLatexEditorProps {
  initialText?: string;
  onSaved: (text: string) => void;
  onChangeText?: (text: string) => void;
}

const COMMON_SYMBOLS = [
  { label: "a/b", insert: "\\frac{a}{b}" },
  { label: "√x", insert: "\\sqrt{x}" },
  { label: "×10ⁿ", insert: "\\times 10^{n}" },
  { label: "θ", insert: "\\theta" },
  { label: "λ", insert: "\\lambda" },
  { label: "Δ", insert: "\\Delta" },
  { label: "Ω", insert: "\\Omega" },
  { label: "≈", insert: "\\approx" },
  { label: "±", insert: "\\pm" },
  { label: "x²", insert: "^{2}" },
  { label: "x₁", insert: "_{1}" },
  { label: "∫", insert: "\\int " },
  { label: "Σ", insert: "\\sum " },
];

export function TypedLatexEditor({
  initialText = "",
  onSaved,
  onChangeText,
}: TypedLatexEditorProps) {
  const [text, setText] = useState(initialText);
  const [renderedHtml, setRenderedHtml] = useState<string>("");
  const [showPreview, setShowPreview] = useState(true);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync internal state when external initialText changes (e.g. question switch)
  useEffect(() => {
    setText(initialText);
  }, [initialText]);

  // Render LaTeX math blocks safely
  useEffect(() => {
    if (!text) {
      setRenderedHtml("<p class='text-[var(--ink-muted)] italic text-xs'>Type your answer above to preview rendered math and equations.</p>");
      return;
    }

    try {
      // Replace $$...$$ display math and $...$ inline math
      const rendered = text
        .replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
          try {
            return katex.renderToString(math, { displayMode: true, throwOnError: false });
          } catch {
            return `<code>${math}</code>`;
          }
        })
        .replace(/\$([^\$\n]+?)\$/g, (_, math) => {
          try {
            return katex.renderToString(math, { displayMode: false, throwOnError: false });
          } catch {
            return `<code>${math}</code>`;
          }
        })
        .replace(/\n/g, "<br/>");

      setRenderedHtml(rendered);
    } catch {
      setRenderedHtml(text.replace(/\n/g, "<br/>"));
    }
  }, [text]);

  const handleChange = (newVal: string) => {
    setText(newVal);
    onChangeText?.(newVal);

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(() => {
      onSaved(newVal);
      setLastSaved(new Date().toLocaleTimeString());
    }, 800);
  };

  const handleInsert = (snippet: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      handleChange(text + snippet);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const nextText = text.substring(0, start) + snippet + text.substring(end);
    handleChange(nextText);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + snippet.length, start + snippet.length);
    }, 10);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] overflow-hidden">
      {/* Symbol Palette Toolbar */}
      <div className="flex flex-wrap items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] uppercase font-semibold text-[var(--ink-muted)] mr-1">
            Math:
          </span>
          {COMMON_SYMBOLS.map((sym) => (
            <button
              key={sym.label}
              type="button"
              onClick={() => handleInsert(sym.insert)}
              className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors active:scale-95"
            >
              {sym.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleInsert("$$\n\n$$")}
            className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] font-mono text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors"
            title="Display equation block"
          >
            $$ block
          </button>
        </div>

        <div className="flex items-center gap-2">
          {lastSaved && (
            <div className="flex items-center gap-1 text-[10px] font-mono text-[var(--ink-muted)]">
              <Check className="h-3 w-3 text-[#059669]" strokeWidth={2} />
              <span>Saved {lastSaved}</span>
            </div>
          )}

          <Button
            type="button"
            variant={showPreview ? "subtle" : "outline"}
            size="sm"
            onClick={() => setShowPreview((v) => !v)}
            className="h-6 px-2 text-[11px] gap-1"
          >
            <Eye className="h-3 w-3" strokeWidth={1.5} />
            Preview
          </Button>
        </div>
      </div>

      {/* Editor & Preview Split View */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Monospace Text Input */}
        <div className="flex-1 flex flex-col p-3 overflow-hidden">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => handleChange(e.target.value)}
            placeholder={`Type your solution here. Use $...$ for inline math (e.g. $v = u + at$) or $$...$$ for multi-line display equations.\n\nFor CS papers, write your pseudocode or python code blocks directly.`}
            className="w-full flex-1 resize-none rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 font-mono text-xs leading-relaxed text-[var(--ink-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--ring-focus)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        {/* Live KaTeX Render Preview Pane */}
        {showPreview && (
          <div className="flex-1 border-t md:border-t-0 md:border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                <Code className="h-3.5 w-3.5" strokeWidth={1.5} />
                Formatted Math Preview
              </div>
              <span className="text-[10px] text-[var(--ink-muted)]">KaTeX AA</span>
            </div>

            <div
              className="text-xs text-[var(--ink-primary)] leading-relaxed space-y-2 select-text"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

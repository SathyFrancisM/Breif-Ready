import { Fragment, useEffect, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bell, BookOpen, Check, CheckCircle2,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Clipboard, ClipboardCheck,
  Copy, Download, FileCheck2, FilePlus2, FileText, Filter, Flag, Gauge, Globe2,
  HelpCircle, LayoutDashboard, ListChecks, LoaderCircle, LockKeyhole, Menu, MessageCircle,
  MoreHorizontal, Pencil, Plus, Printer, RotateCcw, Search, Send, ShieldCheck,
  Sparkles, Trash2, TriangleAlert, X, Zap,
} from "lucide-react";
import type { Analysis, ChecklistTask, ClientQuestion, MissingDecision, Priority, ProjectBrief, Requirement } from "./types";

type Screen = "landing" | "dashboard" | "new" | "workspace";
type Tab = "analysis" | "brief" | "checklist" | "questions";
const STORAGE_KEY = "briefready.projects.v1";
const DRAFT_KEY = "briefready.draft.v1";
const API_BASE = import.meta.env.VITE_API_URL ?? "";
const AREAS = ["Pages and scope", "Functionality", "Content ownership", "Design references", "Deadline", "Budget", "Hosting", "Domain", "Revisions", "Client approvals", "Definition of done"];
const SECTION_TITLES = ["Overview", "Objectives", "Confirmed Scope", "Confirmed Features", "Unclear Requirements", "Missing Decisions", "Technical Considerations", "Pending Approvals", "Definition of Done"];
const QUESTION_MESSAGE = "Hi, thank you for sharing your project requirements. Before we begin development, I would like to clarify a few details to ensure the final result matches your expectations.";
const DEMO_MESSAGE = "Build a modern website for my bakery quickly. It needs online ordering and should look professional.";

function uid() { return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function readProjects(): ProjectBrief[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed as ProjectBrief[] : [];
  } catch { return []; }
}
function makeSections(analysis: Analysis) {
  const confirmed = analysis.requirements.filter((r) => r.status === "confirmed");
  const unclear = analysis.requirements.filter((r) => r.status === "unclear");
  const list = (items: { title: string; category?: string; evidence?: string }[]) => items.length
    ? items.map((item) => `• ${item.title}${item.category ? ` — ${item.category}` : ""}${item.evidence ? ` (“${item.evidence}”)` : ""}`).join("\n")
    : "Not specified in the client message.";
  return {
    "Overview": analysis.projectOverview,
    "Objectives": "Not specified in the client message. Confirm the intended outcome with the client.",
    "Confirmed Scope": list(confirmed),
    "Confirmed Features": list(confirmed.filter((r) => /function|feature/i.test(r.category))),
    "Unclear Requirements": list(unclear),
    "Missing Decisions": list(analysis.missingDecisions),
    "Technical Considerations": "Not specified in the client message. Confirm hosting, domain, integrations, and technical constraints.",
    "Pending Approvals": "Not specified in the client message. Confirm who approves the design and final delivery.",
    "Definition of Done": "Not specified in the client message. Agree on acceptance criteria before development.",
  } satisfies Record<string, string>;
}
function makeTasks(analysis: Analysis): ChecklistTask[] {
  return [
    ...analysis.requirements.map((r) => ({ id: uid(), sourceId: r.id, title: r.title, status: r.status === "confirmed" ? "confirmed" as const : "pending" as const, completed: false })),
    ...analysis.missingDecisions.map((r) => ({ id: uid(), sourceId: r.id, title: `Confirm: ${r.title}`, status: "pending" as const, completed: false })),
  ];
}
function makeProject(message: string, analysis: Analysis): ProjectBrief {
  return {
    id: uid(),
    name: message.split(/\s+/).slice(0, 7).join(" ").replace(/[.,!?]+$/, "") || "Untitled project",
    originalMessage: message,
    analysis,
    sections: makeSections(analysis),
    tasks: makeTasks(analysis),
    updatedAt: new Date().toISOString(),
    manualSections: false,
  };
}
function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}
function completeness(analysis: Analysis) {
  const confirmed = new Set(analysis.requirements.filter((item) => item.status === "confirmed").map((item) => canonicalArea(item.category)));
  const unresolved = new Set([
    ...analysis.requirements.filter((item) => item.status === "unclear").map((item) => canonicalArea(item.category)),
    ...analysis.missingDecisions.map((item) => canonicalArea(item.category)),
  ]);
  const clear = AREAS.filter((area) => confirmed.has(canonicalArea(area)) && !unresolved.has(canonicalArea(area))).length;
  return { clear, total: AREAS.length, percent: Math.round(clear / AREAS.length * 100) };
}
function canonicalArea(category: string) {
  const value = category.toLowerCase();
  if (/page|scope/.test(value)) return "pages and scope";
  if (/function|feature|payment|ordering/.test(value)) return "functionality";
  if (/content|copy|image|photo/.test(value)) return "content ownership";
  if (/design|visual|brand|style/.test(value)) return "design references";
  if (/deadline|timeline|schedule|delivery date/.test(value)) return "deadline";
  if (/budget|cost|price/.test(value)) return "budget";
  if (/hosting|server|deployment/.test(value)) return "hosting";
  if (/domain|url/.test(value)) return "domain";
  if (/revision|feedback/.test(value)) return "revisions";
  if (/approval|sign.off/.test(value)) return "client approvals";
  if (/definition of done|acceptance|success criteria/.test(value)) return "definition of done";
  return value;
}
function supportsRequirementQuote(title: string, category: string, evidence: string) {
  const claimWords = title.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  const stopWords = new Set(["this", "that", "with", "from", "need", "needs", "client", "their", "project", "requirement", "feature", "clarification", "direction"]);
  const words = claimWords.filter((word) => !stopWords.has(word));
  if (!words.length) return false;
  const aliases: Record<string, string[]> = {
    delivery: ["date", "deadline", "launch", "quickly", "fast", "soon"],
    timing: ["date", "deadline", "launch", "quickly", "fast", "soon"],
    deadline: ["date", "launch", "quickly", "fast", "soon"],
    appearance: ["professional", "attractive", "modern"],
    visual: ["design", "style", "modern", "professional", "attractive"],
    direction: ["design", "style", "modern", "professional", "attractive"],
    site: ["website", "web"],
  };
  const quote = evidence.toLowerCase();
  const titleSupported = words.every((word) => quote.includes(word) || (aliases[word] ?? []).some((alias) => quote.includes(alias)));
  const categoryTerms: Record<string, string[]> = {
    "pages and scope": ["page", "website", "site", "scope", "web"],
    functionality: ["function", "feature", "order", "booking", "checkout", "payment", "login", "search"],
    "content ownership": ["content", "copy", "text", "photo", "image", "asset"],
    "design references": ["design", "style", "modern", "professional", "attractive", "visual", "reference"],
    deadline: ["deadline", "date", "launch", "delivery", "timing", "quickly", "fast", "soon"],
    budget: ["budget", "cost", "price", "affordable"],
    hosting: ["hosting", "host", "server"],
    domain: ["domain", "url"],
    revisions: ["revision", "feedback"],
    "client approvals": ["approval", "approve", "sign off"],
    "definition of done": ["definition of done", "acceptance", "success criteria", "done"],
  };
  const topicSupported = (categoryTerms[canonicalArea(category)] ?? []).some((term) => title.toLowerCase().includes(term) || quote.includes(term));
  return titleSupported && topicSupported;
}
async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}
function markdown(project: ProjectBrief) {
  const { analysis } = project;
  const sections = Object.entries(project.sections).map(([title, content]) => `## ${title}\n\n${content}`).join("\n\n");
  const questions = analysis.clientQuestions.map((q) => `- [${q.priority.toUpperCase()}] ${q.question}`).join("\n") || "No questions yet.";
  const checklist = project.tasks.map((task) => `- [${task.completed ? "x" : " "}] **${task.status === "confirmed" ? "Confirmed" : "Pending confirmation"}** — ${task.title}${task.manual ? " *(manually added)*" : ""}`).join("\n") || "No checklist tasks.";
  const evidence = analysis.requirements.map((r) => `- **${r.title}** (${r.status}, ${r.category})\n  - Quote: “${r.evidence}”\n  - ${r.reason}${r.suggestedClarification ? `\n  - Clarify: ${r.suggestedClarification}` : ""}`).join("\n");
  const missing = analysis.missingDecisions.map((item) => `- **${item.title}** (${item.category}) — ${item.reason}\n  - Ask: ${item.suggestedQuestion}`).join("\n");
  return `# ${project.name}\n\n> BriefReady project brief · ${formatDate(project.updatedAt)}${analysis.sample ? " · SAMPLE RESULTS" : ""}\n\n${sections}\n\n## Requirement evidence\n\n${evidence}\n\n## Missing decisions\n\n${missing || "No missing decisions."}\n\n## Deliverables checklist\n\n${checklist}\n\n## Client questions\n\n${questions}\n\n## Original client message\n\n> ${project.originalMessage.replace(/\n/g, "\n> ")}\n\n---\n*Completeness reflects information present in the message; it does not guarantee project readiness.*`;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("landing");
  const [projects, setProjects] = useState<ProjectBrief[]>(readProjects);
  const [activeId, setActiveId] = useState("");
  const [tab, setTab] = useState<Tab>("analysis");
  const [draft, setDraft] = useState(() => localStorage.getItem(DRAFT_KEY) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [clientPreview, setClientPreview] = useState(false);
  const active = projects.find((project) => project.id === activeId);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(projects)); }, [projects]);
  useEffect(() => { localStorage.setItem(DRAFT_KEY, draft); }, [draft]);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setClientPreview(false); setMobileNav(false); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "n") {
        event.preventDefault();
        setScreen("new");
        setMobileNav(false);
        setError("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function navigate(next: Screen) {
    setScreen(next);
    setMobileNav(false);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function updateProject(id: string, change: (project: ProjectBrief) => ProjectBrief) {
    setProjects((current) => current.map((project) => project.id === id ? { ...change(project), updatedAt: new Date().toISOString() } : project));
  }
  async function analyse(message: string, demo = false) {
    setError("");
    if (!demo && message.trim().length < 12) { setError("Add a little more detail first — at least 12 characters."); return; }
    if (!demo && message.length > 12000) { setError("Your message is over the 12,000-character limit. Trim it down and try again."); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API_BASE}${demo ? "/api/demo" : "/api/analyze"}`, demo ? { method: "GET" } : {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }),
      });
      let data: { error?: string; originalMessage?: string; analysis?: Analysis };
      try { data = await response.json() as typeof data; }
      catch { throw new Error("The BriefReady API returned an unreadable response. Check that the backend is running and try again."); }
      if (!response.ok) throw new Error(data.error ?? "Analysis failed. Please try again.");
      if (!data.analysis || !data.originalMessage) throw new Error("The server returned an incomplete analysis. Nothing has been saved.");
      const project = makeProject(data.originalMessage, data.analysis);
      setProjects((current) => [project, ...current]);
      setActiveId(project.id);
      setTab("analysis");
      setDraft("");
      setScreen("workspace");
      setNotice(data.analysis.sample ? "Sample analysis ready — clearly labelled as a demo." : "Analysis verified and saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reach BriefReady. Check that the backend is running, then retry or use Demo mode.");
    } finally { setBusy(false); }
  }
  function removeProject(id: string) {
    if (!window.confirm("Delete this project and its saved analysis from this browser?")) return;
    setProjects((current) => current.filter((project) => project.id !== id));
    if (activeId === id) { setActiveId(""); setScreen("dashboard"); }
    setNotice("Project deleted.");
  }

  return (
    <div className="app-shell">
      {screen === "landing" ? (
        <Landing onStart={() => navigate("dashboard")} onDemo={() => { navigate("new"); void analyse(DEMO_MESSAGE, true); }} />
      ) : (
        <div className="application">
          <Sidebar screen={screen} onNavigate={navigate} mobileOpen={mobileNav} closeMobile={() => setMobileNav(false)} onNew={() => navigate("new")} onChecklist={() => { if (active) { setTab("checklist"); navigate("workspace"); } else { navigate("dashboard"); setNotice("Open a project brief to see its checklist."); } }} onNotice={setNotice} />
          <main className="main-area">
            <header className="topbar">
              <button className="icon-btn mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={19} /></button>
              <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /> <strong>{screen === "workspace" ? active?.name ?? "Project" : screen === "new" ? "New brief" : "Overview"}</strong></div>
              <div className="topbar-right"><span className="local-badge"><span /> Local workspace</span><button className="icon-btn" aria-label="Help and information" onClick={() => setNotice("Your briefs stay in this browser. Live AI requests are sent to your configured backend.")}><CircleHelp size={18} /></button><div className="avatar">B</div></div>
            </header>
            {screen === "dashboard" && <Dashboard projects={projects} onNew={() => navigate("new")} onOpen={(id) => { setActiveId(id); setTab("analysis"); navigate("workspace"); }} onDemo={() => { void analyse(DEMO_MESSAGE, true); }} onDelete={removeProject} />}
            {screen === "new" && <NewBrief draft={draft} setDraft={setDraft} busy={busy} error={error} onAnalyse={() => void analyse(draft)} onDemo={() => void analyse(DEMO_MESSAGE, true)} onBack={() => navigate("dashboard")} onClear={() => { setDraft(""); setError(""); }} />}
            {screen === "workspace" && active && <Workspace project={active} tab={tab} setTab={setTab} update={(change) => updateProject(active.id, change)} onBack={() => navigate("dashboard")} onClientPreview={() => setClientPreview(true)} onNotice={setNotice} />}
            {screen === "workspace" && !active && <div className="empty-page"><FileText size={30} /><h2>No brief selected</h2><button className="button primary" onClick={() => navigate("dashboard")}>Back to projects</button></div>}
          </main>
        </div>
      )}
      {busy && <div className="loading-overlay" role="status"><div className="loading-card"><div className="loading-orb"><Sparkles size={25} /></div><h3>{screen === "new" ? "Reading between the lines" : "Preparing sample results"}</h3><p>Separating what your client said from what still needs an answer.</p><div className="loading-track"><span /></div><small>Your original message stays unchanged.</small></div></div>}
      {clientPreview && active && <ClientPreview project={active} onClose={() => setClientPreview(false)} onCopy={async (text) => { await copyText(text); setNotice("Client preview copied to clipboard."); }} />}
      {notice && <div className="toast"><Check size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14} /></button></div>}
    </div>
  );
}

function Sidebar({ screen, onNavigate, mobileOpen, closeMobile, onNew, onChecklist, onNotice }: { screen: Screen; onNavigate: (screen: Screen) => void; mobileOpen: boolean; closeMobile: () => void; onNew: () => void; onChecklist: () => void; onNotice: (message: string) => void }) {
  return <>
    {mobileOpen && <button className="mobile-backdrop" onClick={closeMobile} aria-label="Close navigation" />}
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <button className="brand-lockup" onClick={() => onNavigate("dashboard")}><span className="brand-mark"><FileCheck2 size={20} strokeWidth={2.25} /></span><span>briefready<span className="brand-dot">.</span></span></button>
      <div className="workspace-switch"><span className="workspace-avatar">S</span><span className="workspace-name">Studio workspace<small>Personal workspace</small></span><button className="icon-btn workspace-info" onClick={() => onNotice("BriefReady stores projects locally in this browser; no account or workspace switching is required.")} aria-label="About this workspace"><ChevronDown size={15} /></button></div>
      <div className="side-label">WORKSPACE</div>
      <button className={`nav-item ${screen === "dashboard" ? "nav-active" : ""}`} onClick={() => onNavigate("dashboard")}><LayoutDashboard size={17} /> Overview</button>
      <button className={`nav-item ${screen === "new" ? "nav-active" : ""}`} onClick={onNew}><FilePlus2 size={17} /> New brief <span className="nav-shortcut">⌘ N</span></button>
      <div className="side-divider" />
      <div className="side-label">YOUR WORKSPACE <span className="side-count">LOCAL</span></div>
      <button className="nav-item" onClick={() => onNavigate("dashboard")}><FileText size={17} /> Project briefs</button>
      <button className="nav-item" onClick={onChecklist}><ListChecks size={17} /> Checklists</button>
      <div className="sidebar-bottom">
        <div className="sidebar-help"><div className="help-icon"><Sparkles size={16} /></div><strong>Good work starts with clarity.</strong><p>Make sure you know what “done” means before the first line of code.</p><button onClick={() => onNavigate("new")}>Start a new brief <ArrowRight size={14} /></button></div>
        <div className="profile-row"><div className="avatar avatar-small">S</div><div className="profile-name">Your workspace<small>Free plan</small></div><MoreHorizontal size={17} /></div>
      </div>
    </aside>
  </>;
}

function Landing({ onStart, onDemo }: { onStart: () => void; onDemo: () => void }) {
  const [showHow, setShowHow] = useState(false);
  return <main className="landing">
    <header className="landing-nav"><button className="brand-lockup" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><span className="brand-mark"><FileCheck2 size={20} /></span><span>briefready<span className="brand-dot">.</span></span></button><nav><a href="#how">How it works</a><a href="#why">Why BriefReady</a></nav><button className="button nav-cta" onClick={onStart}>Open workspace <ArrowRight size={15} /></button></header>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-dot" /> YOUR CLIENT SAID “MAKE IT POP” AGAIN?</div><h1>Turn Unclear Client Requests Into <span>Clear Project Plans.</span></h1><p className="hero-tagline">From a vague client request to a clear, editable project brief, before development begins.</p><p className="hero-subtitle">Stop guessing what your clients want. Analyse requirements, discover missing details and create development-ready project briefs with AI.</p><div className="hero-actions"><button className="button primary button-large" onClick={onStart}>Create Your First Brief <ArrowRight size={17} /></button><button className="button secondary button-large" onClick={onDemo}><span className="play-symbol">▶</span> Try Interactive Demo</button></div><div className="hero-trust"><div className="trust-avatars"><span>J</span><span>M</span><span>A</span><span>+</span></div><span>Made for people who build things.</span><span className="trust-sep" /> <ShieldCheck size={14} /> Your message stays yours</div></div>
      <div className="hero-visual"><div className="preview-decor decor-one" /><div className="preview-decor decor-two" /><div className="preview-window"><div className="preview-titlebar"><div className="preview-brand-mini"><span className="brand-mark tiny"><FileCheck2 size={12} /></span><b>briefready</b></div><span className="preview-status"><span /> Analysis complete</span><MoreHorizontal size={16} /></div><div className="preview-project"><span>PROJECT BRIEF <span className="sample-pill">SAMPLE</span></span><h3>Bakery website</h3><p>Last updated just now</p></div><div className="preview-progress"><div><span>Information completeness</span><strong>0%</strong></div><div className="progress-line"><span style={{ width: "0%" }} /></div><small>0 of 11 decision areas fully resolved</small></div><div className="preview-stats"><div><span className="tiny-status green-dot" />Confirmed<strong>2</strong></div><div><span className="tiny-status yellow-dot" />Unclear<strong>3</strong></div><div><span className="tiny-status red-dot" />Missing<strong>12</strong></div></div><div className="preview-divider" /><div className="preview-section-head"><strong>Latest findings</strong><span>View all <ArrowRight size={12} /></span></div><div className="preview-finding"><span className="status-icon green-bg"><Check size={12} /></span><div><b>Online ordering</b><small>Confirmed · Functionality</small><q>“It needs online ordering”</q></div></div><div className="preview-finding"><span className="status-icon yellow-bg"><TriangleAlert size={12} /></span><div><b>Visual direction</b><small>Unclear · Design</small><q>“modern” — what style do they mean?</q></div></div><div className="preview-note"><LockKeyhole size={13} /><span>Every finding is grounded in the client's words.</span></div></div><div className="floating-proof"><div className="floating-check"><Check size={15} /></div><div><strong>“No more guessing.”</strong><small>That's the whole point.</small></div></div></div>
    </section>
    <section className="signal-strip"><div><span>01</span>Built for real client messages</div><div><span>02</span>Evidence, not assumptions</div><div><span>03</span>Ready before development</div></section>
    <section className="how-section" id="how"><div className="section-kicker">A BETTER WAY TO GET TO “LET'S BUILD IT”</div><h2>Clear before you commit.</h2><p className="section-intro">No elaborate onboarding. No ceremony. Just the clarity you wish you had before the last project.</p><div className="how-grid"><div className="how-card"><span className="how-number">01</span><div className="how-illustration message-illus"><div><span className="bubble-dot" /><span className="bubble-line wide" /><span className="bubble-line" /><span className="bubble-line short" /></div><div><span className="bubble-dot blue" /><span className="bubble-line wide" /><span className="bubble-line short" /></div><span className="illus-channel">WHATSAPP · EMAIL · ANYTHING</span></div><h3>Bring the original</h3><p>Paste that half-finished email, chat, or voice-note transcript. No rewriting it to make it make sense.</p></div><div className="how-card"><span className="how-number">02</span><div className="how-illustration classify-illus"><div><span className="mini-pill pill-green"><Check size={11} /> Said</span><span className="mini-pill pill-yellow"><TriangleAlert size={11} /> Unclear</span><span className="mini-pill pill-red"><X size={11} /> Missing</span></div><Sparkles className="classify-sparkle" size={27} /></div><h3>Separate signal from guesswork</h3><p>AI shows what was actually said, what needs a definition, and what nobody brought up yet.</p></div><div className="how-card"><span className="how-number">03</span><div className="how-illustration plan-illus"><div className="plan-paper"><span className="plan-check"><Check size={11} /></span><span className="plan-line" /><span className="plan-line short" /><span className="plan-check" /><span className="plan-line" /></div><ArrowRight size={18} className="plan-arrow" /><div className="plan-paper plan-paper-blue"><span className="plan-check"><Check size={11} /></span><span className="plan-line" /><span className="plan-line short" /></div></div><h3>Make the next step obvious</h3><p>A project brief, a sensible checklist, and questions you can send—ready to edit and share.</p></div></div></section>
    <section className="classification-section" id="why"><div className="classification-copy"><div className="section-kicker">THE LINE WE NEVER CROSS</div><h2>An assumption isn't a requirement.</h2><p>BriefReady won't quietly fill in the blanks and call it a brief. Every important detail gets a status, a reason, and—when needed—a question to take back to your client.</p><div className="principle-callout"><ShieldCheck size={19} /><span>“AI doesn't guess what your client wants. It shows what the client actually said, identifies what remains unclear and tells you exactly what to ask next.”</span></div></div><div className="classification-list"><div className="class-row class-confirmed"><span className="class-indicator"><Check size={15} /></span><div><strong>Confirmed</strong><p>Explicitly stated, with the exact quote to prove it.</p></div><span className="class-label">THEY SAID THIS</span></div><div className="class-row class-unclear"><span className="class-indicator"><TriangleAlert size={15} /></span><div><strong>Unclear</strong><p>Mentioned, but vague enough to mean more than one thing.</p></div><span className="class-label">ASK WHAT THEY MEAN</span></div><div className="class-row class-missing"><span className="class-indicator"><X size={15} /></span><div><strong>Missing</strong><p>Not in the message. Shown as a decision—not a quote.</p></div><span className="class-label">NOT MENTIONED</span></div></div></section>
    <section className="quote-band"><div className="quote-icon"><Sparkles size={21} /></div><div><div className="section-kicker">THE BRIEFREADY DIFFERENCE</div><h2>No mind reading. Just better questions.</h2><p>Tools that help you understand your clients—not tools that pretend they already do.</p></div><button className="button primary" onClick={onStart}>Make your first brief <ArrowRight size={15} /></button></section>
    <footer className="landing-footer"><button className="brand-lockup" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><span className="brand-mark"><FileCheck2 size={19} /></span><span>briefready<span className="brand-dot">.</span></span></button><span>Make the brief make sense.</span><div><a href="#how" onClick={() => setShowHow(!showHow)}>How it works</a><button onClick={onDemo}>See sample results</button></div></footer>
    {showHow && <div className="sr-only">Paste a message, analyse requirements, then edit and share a project brief.</div>}
  </main>;
}

function Dashboard({ projects, onNew, onOpen, onDemo, onDelete }: { projects: ProjectBrief[]; onNew: () => void; onOpen: (id: string) => void; onDemo: () => void; onDelete: (id: string) => void }) {
  const pending = projects.reduce((total, project) => total + project.analysis.missingDecisions.length + project.analysis.requirements.filter((r) => r.status === "unclear").length, 0);
  const confirmed = projects.reduce((total, project) => total + project.analysis.requirements.filter((r) => r.status === "confirmed").length, 0);
  return <div className="page-wrap dashboard-page">
    <div className="welcome-row"><div><div className="eyebrow muted-eyebrow"><span className="eyebrow-dot" /> YOUR CLARITY, AT A GLANCE</div><h1>Good morning. <span>Let's get clear.</span></h1><p>Make the brief make sense before you build the thing.</p></div><button className="button primary" onClick={onNew}><Plus size={17} /> Create new brief</button></div>
    <div className="stats-grid"><StatCard icon={<FileText size={18} />} label="Total briefs" value={projects.length} detail="Saved in this browser" tint="blue" /><StatCard icon={<CheckCircle2 size={18} />} label="Confirmed details" value={confirmed} detail="Backed by client quotes" tint="green" /><StatCard icon={<MessageCircle size={18} />} label="Open questions" value={pending} detail="Clarity still to find" tint="amber" /></div>
    <div className="dash-section-head"><div><h2>Recent projects</h2><p>Your recent project briefs, all in one place.</p></div>{projects.length > 0 && <button className="text-button" onClick={onNew}>New brief <ArrowRight size={14} /></button>}</div>
    {projects.length === 0 ? <div className="empty-state"><div className="empty-art"><FileCheck2 size={32} /></div><span className="section-kicker">NOTHING TO SECOND-GUESS YET</span><h3>Your next clear project starts here.</h3><p>Paste what your client actually said. We'll help you find what's clear, what's not, and what to ask next.</p><div className="empty-actions"><button className="button primary" onClick={onNew}><Plus size={16} /> Create your first brief</button><button className="button secondary" onClick={onDemo}><Sparkles size={15} /> Explore sample results</button></div></div> : <div className="projects-table"><div className="table-head"><span>PROJECT</span><span>STATUS</span><span>OPEN ITEMS</span><span>LAST UPDATED</span><span /></div>{projects.map((project) => <div className="project-row" key={project.id}><button className="project-cell" onClick={() => onOpen(project.id)}><span className={`project-icon ${project.analysis.sample ? "sample-project-icon" : ""}`}><FileText size={17} /></span><span><strong>{project.name}</strong><small>{project.analysis.sample ? "Sample results · Demo" : `${project.analysis.requirements.length} extracted details`}</small></span></button><div><span className={`project-status ${project.analysis.sample ? "status-sample" : "status-done"}`}><span />{project.analysis.sample ? "Sample results" : "Analysis ready"}</span></div><div className="open-count"><MessageCircle size={14} />{project.analysis.missingDecisions.length + project.analysis.requirements.filter((r) => r.status === "unclear").length} questions</div><span className="project-date">{formatDate(project.updatedAt)}</span><button className="icon-btn delete-project" onClick={() => onDelete(project.id)} aria-label={`Delete ${project.name}`}><Trash2 size={15} /></button></div>)}</div>}
    <div className="dashboard-bottom"><div className="dash-tip"><div className="tip-icon"><ShieldCheck size={19} /></div><div><strong>Client words stay client words.</strong><p>Exact quotes keep every confirmed detail grounded in what was actually said.</p></div><ArrowRight size={16} /></div><div className="dash-demo"><div className="demo-icon"><Sparkles size={18} /></div><div><strong>New to BriefReady?</strong><p>Walk through a fully worked sample.</p></div><button onClick={onDemo}>See the demo <ArrowRight size={14} /></button></div></div>
  </div>;
}

function StatCard({ icon, label, value, detail, tint }: { icon: React.ReactNode; label: string; value: number; detail: string; tint: string }) {
  return <div className="stat-card"><div className={`stat-icon ${tint}`}>{icon}</div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}

function NewBrief({ draft, setDraft, busy, error, onAnalyse, onDemo, onBack, onClear }: { draft: string; setDraft: (value: string) => void; busy: boolean; error: string; onAnalyse: () => void; onDemo: () => void; onBack: () => void; onClear: () => void }) {
  const remaining = Math.max(0, 12000 - draft.length);
  return <div className="new-page">
    <button className="back-link" onClick={onBack}><ArrowLeft size={15} /> Back to overview</button>
    <div className="new-header"><div className="new-step"><span>01</span> NEW PROJECT BRIEF</div><h1>What did your client <span>ask for?</span></h1><p>Paste their message, email, or project description. We'll identify what's confirmed, unclear, and missing—without changing a word of the original.</p></div>
    <div className="editor-card"><div className="editor-head"><div><span className="editor-icon"><MessageCircle size={17} /></span><div><strong>The original message</strong><small>Keep it exactly as your client sent it.</small></div></div><div className="editor-actions"><button className="text-button" onClick={() => setDraft(DEMO_MESSAGE)}><Sparkles size={14} /> Use sample</button><button className="icon-btn" disabled={!draft} onClick={onClear} aria-label="Clear message"><Trash2 size={15} /></button></div></div><textarea className="brief-editor" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={"Paste your client's message here...\n\nFor example: “I need a simple website for my new café. It should look great on mobile and have an online booking form. Ideally we can launch pretty soon.”"} aria-label="Original client message" /><div className="editor-footer"><div className="privacy-note"><LockKeyhole size={14} />Your message is saved only in this browser. Live analysis sends it securely to your configured AI provider.</div><span className={remaining < 600 ? "char-warning" : ""}>{draft.length.toLocaleString()} / 12,000 characters</span></div></div>
    {error && <div className="error-box" role="alert"><TriangleAlert size={17} /><div><strong>Couldn't analyse this message.</strong><p>{error}</p></div><button className="button secondary button-small" onClick={onAnalyse}>Try again</button></div>}
    <div className="analyse-row"><div className="analyse-assurance"><ShieldCheck size={17} /><span><strong>No invented requirements.</strong><br />Every quote is verified against the original message.</span></div><button className="button primary analyse-button" disabled={busy || draft.trim().length < 12} onClick={onAnalyse}><Sparkles size={17} /> Analyse requirements <ArrowRight size={16} /></button></div>
    <div className="new-bottom-note"><span>Prefer a walkthrough?</span><button onClick={onDemo}>Open the bakery sample <ArrowRight size={13} /></button><span className="new-note-spacer" /><ShieldCheck size={14} />Analysis fails safely. Your message is never replaced with sample results.</div>
  </div>;
}

function Workspace({ project, tab, setTab, update, onBack, onClientPreview, onNotice }: { project: ProjectBrief; tab: Tab; setTab: (tab: Tab) => void; update: (change: (project: ProjectBrief) => ProjectBrief) => void; onBack: () => void; onClientPreview: () => void; onNotice: (message: string) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "confirmed" | "unclear" | "missing">("all");
  const score = completeness(project.analysis);
  function updateRequirement(id: string, patch: Partial<Requirement>) {
    const previous = project.analysis.requirements.find((item) => item.id === id);
    const candidate = previous ? { ...previous, ...patch } : undefined;
    const safePatch = candidate?.status === "confirmed" && !supportsRequirementQuote(candidate.title, candidate.category, candidate.evidence)
      ? { ...patch, status: "unclear" as const, suggestedClarification: patch.suggestedClarification || `Please confirm what “${candidate.title}” means for this project.` }
      : patch;
    update((p) => ({
      ...p,
      analysis: { ...p.analysis, requirements: p.analysis.requirements.map((r) => r.id === id ? { ...r, ...safePatch, manual: true } : r) },
      tasks: previous ? p.tasks.map((task) => task.sourceId === id ? { ...task, title: safePatch.title ?? task.title, status: (safePatch.status ?? previous.status) === "confirmed" ? "confirmed" : "pending" } : task) : p.tasks,
    }));
  }
  function deleteRequirement(id: string) {
    const removed = project.analysis.requirements.find((item) => item.id === id);
    update((p) => ({ ...p, analysis: { ...p.analysis, requirements: p.analysis.requirements.filter((r) => r.id !== id) }, tasks: p.tasks.filter((task) => task.sourceId !== id && (task.sourceId || task.title !== removed?.title)) }));
  }
  function addRequirement() {
    const item: Requirement = { id: uid(), title: "New decision to clarify", category: "Other", status: "unclear", evidence: "", reason: "Added manually. This was not stated by the client.", suggestedClarification: "What should the client confirm?", manual: true, userAdded: true };
    update((p) => ({ ...p, analysis: { ...p.analysis, requirements: [...p.analysis.requirements, item] }, tasks: [...p.tasks, { id: uid(), sourceId: item.id, title: item.title, status: "pending", completed: false, manual: true }] }));
  }
  function deleteMissing(id: string) {
    const removed = project.analysis.missingDecisions.find((item) => item.id === id);
    update((p) => ({ ...p, analysis: { ...p.analysis, missingDecisions: p.analysis.missingDecisions.filter((r) => r.id !== id) }, tasks: p.tasks.filter((task) => task.sourceId !== id && (task.sourceId || task.title !== `Confirm: ${removed?.title}`)) }));
  }
  function updateMissing(id: string, patch: Partial<MissingDecision>) {
    const previous = project.analysis.missingDecisions.find((item) => item.id === id);
    update((p) => ({
      ...p,
      analysis: { ...p.analysis, missingDecisions: p.analysis.missingDecisions.map((r) => r.id === id ? { ...r, ...patch, manual: true } : r) },
      tasks: previous ? p.tasks.map((task) => task.sourceId === id ? { ...task, title: patch.title ? `Confirm: ${patch.title}` : task.title } : task) : p.tasks,
    }));
  }
  function addMissing() {
    const item: MissingDecision = { id: uid(), title: "New decision", category: "Other", reason: "Added manually. Not stated in the client message.", suggestedQuestion: "What should the client confirm?", manual: true };
    update((p) => ({ ...p, analysis: { ...p.analysis, missingDecisions: [...p.analysis.missingDecisions, item] }, tasks: [...p.tasks, { id: uid(), sourceId: item.id, title: `Confirm: ${item.title}`, status: "pending", completed: false, manual: true }] }));
  }
  function resetBrief() {
    update((p) => ({ ...p, sections: makeSections(p.analysis), manualSections: false }));
    onNotice("Brief sections reset to the generated version.");
  }
  async function copySection(text: string, success: string) {
    try { await copyText(text); onNotice(success); }
    catch { onNotice("Clipboard access was unavailable. Select and copy the text instead."); }
  }
  function downloadMarkdown() {
    const blob = new Blob([markdown(project)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-brief.md`; anchor.click();
    URL.revokeObjectURL(url);
    onNotice("Markdown brief downloaded.");
  }
  return <div className="workspace-page">
    <div className="workspace-heading"><button className="back-link" onClick={onBack}><ArrowLeft size={15} /> All projects</button><div className="workspace-title-row"><div><div className="project-type"><span className={project.analysis.sample ? "sample-pill" : "live-pill"}>{project.analysis.sample ? "SAMPLE RESULTS" : "PROJECT BRIEF"}</span><span className="updated-note">Updated {formatDate(project.updatedAt)}</span></div><h1>{project.name}</h1><p>{project.analysis.projectOverview}</p></div><div className="workspace-actions"><button className="button secondary button-small" onClick={onClientPreview}><Globe2 size={15} /> Client view</button>    <div className="export-menu"><details><summary className="button secondary button-small"><Download size={15} /> Export <ChevronDown size={13} /></summary><div className="export-dropdown"><button onClick={downloadMarkdown}><FileText size={14} /> Download Markdown</button><button onClick={() => window.print()}><Printer size={14} /> Print / Save as PDF</button><button onClick={() => void copySection(markdown(project), "Full brief copied to clipboard.")}><Copy size={14} /> Copy full brief</button></div></details></div></div></div></div>
    <div className="workspace-score-row"><div className="completeness-card"><div className="score-gauge"><svg viewBox="0 0 42 42" aria-hidden="true"><circle className="gauge-track" cx="21" cy="21" r="16" /><circle className="gauge-value" cx="21" cy="21" r="16" strokeDasharray={`${score.percent} 100`} /></svg><span>{score.percent}%</span></div><div className="score-copy"><strong>Information completeness</strong><p><b>{score.clear} of {score.total}</b> decision areas explicitly confirmed</p></div><div className="score-info" title="Measures only what the client explicitly stated. It does not guarantee project readiness."><CircleHelp size={15} /></div><div className="score-disclaimer">Not a project-readiness score.</div></div><div className="score-statuses"><span className="score-status green-text"><i />{project.analysis.requirements.filter((r) => r.status === "confirmed").length} confirmed</span><span className="score-status yellow-text"><i />{project.analysis.requirements.filter((r) => r.status === "unclear").length} unclear</span><span className="score-status red-text"><i />{project.analysis.missingDecisions.length} missing</span></div></div>
    {project.analysis.reviewFlags.length > 0 && <div className="review-banner"><TriangleAlert size={16} /><div><strong>{project.analysis.sample ? "Sample results — not your client’s analysis" : "Review flagged items before sharing"}</strong><p>{project.analysis.reviewFlags.join(" ")}</p></div></div>}
    <div className="workspace-main">
      <OriginalMessage project={project} onNotice={onNotice} />
      <section className="results-panel">
        <div className="tabs-row">{([{ id: "analysis", label: "Analysis", icon: <Sparkles size={15} />, count: undefined }, { id: "brief", label: "Project brief", icon: <FileText size={15} />, count: undefined }, { id: "checklist", label: "Checklist", icon: <ClipboardCheck size={15} />, count: undefined }, { id: "questions", label: "Client questions", icon: <MessageCircle size={15} />, count: project.analysis.clientQuestions.length }] as const).map((item) => <button key={item.id} className={`tab-button ${tab === item.id ? "tab-active" : ""}`} onClick={() => setTab(item.id)}>{item.icon}{item.label}{item.count !== undefined && <span className="tab-count">{item.count}</span>}</button>)}</div>
        {tab === "analysis" && <div className="tab-content analysis-content"><div className="analysis-toolbar"><div><h2>Requirement analysis</h2><p>Every confirmed and unclear item traces back to the original message.</p></div><button className="icon-btn" title="Copy analysis" onClick={() => void copySection(project.analysis.requirements.map((r) => `${r.status.toUpperCase()}: ${r.title} — “${r.evidence}”`).join("\n"), "Analysis copied.")}><Copy size={15} /></button></div><div className="analysis-filters"><label className="search-field"><Search size={15} /><input placeholder="Search requirements..." value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label><div className="filter-field"><Filter size={14} /><select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} aria-label="Filter requirements"><option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="unclear">Unclear</option><option value="missing">Missing</option></select></div></div>
          <div className="analysis-section"><SectionTitle title="Confirmed" count={project.analysis.requirements.filter((r) => r.status === "confirmed").length} status="green" hint="Explicitly stated by the client" />{project.analysis.requirements.filter((r) => r.status === "confirmed" && filterMatches(r, filter, query)).map((r) => <RequirementCard key={r.id} item={r} original={project.originalMessage} onChange={(patch) => updateRequirement(r.id, patch)} onDelete={() => deleteRequirement(r.id)} onNotice={onNotice} />)}{!project.analysis.requirements.some((r) => r.status === "confirmed" && filterMatches(r, filter, query)) && <div className="section-empty">No confirmed requirements match this filter.</div>}</div>
          <div className="analysis-section"><SectionTitle title="Unclear" count={project.analysis.requirements.filter((r) => r.status === "unclear").length} status="yellow" hint="Mentioned, but needs clarification" />{project.analysis.requirements.filter((r) => r.status === "unclear" && filterMatches(r, filter, query)).map((r) => <RequirementCard key={r.id} item={r} original={project.originalMessage} onChange={(patch) => updateRequirement(r.id, patch)} onDelete={() => deleteRequirement(r.id)} onNotice={onNotice} />)}{!project.analysis.requirements.some((r) => r.status === "unclear" && filterMatches(r, filter, query)) && <div className="section-empty">No unclear requirements match this filter.</div>}</div>
          <div className="analysis-section"><SectionTitle title="Missing decisions" count={project.analysis.missingDecisions.length} status="red" hint="Important details not mentioned" />{project.analysis.missingDecisions.filter((r) => (filter === "all" || filter === "missing") && `${r.title} ${r.category}`.toLowerCase().includes(query.toLowerCase())).map((r) => <MissingCard key={r.id} item={r} onChange={(patch) => updateMissing(r.id, patch)} onDelete={() => deleteMissing(r.id)} />)}{!project.analysis.missingDecisions.some((r) => (filter === "all" || filter === "missing") && `${r.title} ${r.category}`.toLowerCase().includes(query.toLowerCase())) && <div className="section-empty">No missing decisions match this filter.</div>}</div>
          <div className="analysis-add-row"><button className="text-button" onClick={addRequirement}><Plus size={14} /> Add an unclear requirement</button><button className="text-button" onClick={addMissing}><Plus size={14} /> Add a missing decision</button></div>
        </div>}
        {tab === "brief" && <div className="tab-content"><div className="analysis-toolbar"><div><h2>Your editable project brief</h2><p>Every section is yours to shape. Manual edits never become client-confirmed requirements.</p></div><button className="button secondary button-small" onClick={resetBrief}><RotateCcw size={14} /> Reset generated</button></div><div className="manual-edits-note"><Pencil size={14} />{project.manualSections ? "Manual edits — these sections have been changed." : "Generated from the analysis. Edit any section; your changes are saved automatically."}</div><div className="brief-sections">{SECTION_TITLES.map((title) => <div className="brief-section-card" key={title}><div className="brief-section-head"><label htmlFor={`section-${title}`}><span className="brief-section-icon"><FileText size={15} /></span>{title}{project.manualSections && <span className="manual-chip">MANUAL EDIT</span>}</label><button className="icon-btn" title={`Copy ${title}`} onClick={() => void copySection(project.sections[title] ?? "", `${title} copied.`)}><Copy size={14} /></button></div><textarea id={`section-${title}`} value={project.sections[title] ?? ""} onChange={(event) => update((p) => ({ ...p, sections: { ...p.sections, [title]: event.target.value }, manualSections: true }))} rows={Math.max(3, Math.min(7, (project.sections[title] ?? "").split("\n").length + 1))} /></div>)}</div></div>}
        {tab === "checklist" && <Checklist project={project} update={update} onNotice={onNotice} />}
        {tab === "questions" && <Questions project={project} update={update} onNotice={onNotice} />}
      </section>
    </div>
    <div className="workspace-footer"><span><ShieldCheck size={14} />Your original client message is preserved exactly as provided.</span><button onClick={onClientPreview}><Globe2 size={14} /> Preview client view <ArrowRight size={13} /></button></div>
    <PrintBrief project={project} />
  </div>;
}
function filterMatches(r: Requirement, filter: string, query: string) {
  return (filter === "all" || filter === r.status) && `${r.title} ${r.category} ${r.evidence} ${r.reason}`.toLowerCase().includes(query.toLowerCase());
}
function SectionTitle({ title, count, status, hint }: { title: string; count: number; status: string; hint: string }) {
  return <div className="analysis-section-title"><div className={`section-status-mark ${status}`} /> <div><h3>{title}<span>{count}</span></h3><small>{hint}</small></div></div>;
}
function RequirementCard({ item, original, onChange, onDelete, onNotice }: { item: Requirement; original: string; onChange: (patch: Partial<Requirement>) => void; onDelete: () => void; onNotice: (message: string) => void }) {
  const [editing, setEditing] = useState(false);
  const quoteRef = useRef<HTMLDivElement>(null);
  function jumpToQuote() {
    const anchor = item.evidence ? document.getElementById(`quote-${item.id}`) : null;
    anchor?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (!item.evidence || !original.includes(item.evidence)) onNotice("This manually added item has no verified client quote.");
  }
  const canConfirm = !item.userAdded && Boolean(item.evidence) && original.includes(item.evidence) && supportsRequirementQuote(item.title, item.category, item.evidence);
  return <article className={`requirement-card req-${item.status}`}>
    <div className="requirement-card-main"><div className={`status-icon ${item.status === "confirmed" ? "green-bg" : "yellow-bg"}`}>{item.status === "confirmed" ? <Check size={12} /> : <TriangleAlert size={12} />}</div><div className="requirement-body">
      <div className="requirement-title-row"><strong>{item.title}</strong><span className="category-chip">{item.category}</span>{item.manual && <span className="manual-chip">MANUAL</span>}</div>
      {item.evidence && <button className="evidence-quote" onClick={jumpToQuote}><span>“{item.evidence}”</span><ArrowRight size={13} /></button>}
      {!item.evidence && <div className="manual-provenance">Added manually — this is not a client quote.</div>}
      <p className="requirement-reason">{item.reason}</p>
      {item.status === "unclear" && item.suggestedClarification && <div className="clarify-callout"><span><CircleHelp size={13} /> Suggested clarification</span><p>{item.suggestedClarification}</p></div>}
    </div><div className="requirement-actions"><button className="icon-btn" title="Edit requirement" onClick={() => setEditing(!editing)}><Pencil size={14} /></button><button className="icon-btn" title="Delete requirement" onClick={onDelete}><Trash2 size={14} /></button></div></div>
    {editing && <div className="inline-edit-form"><label>Title<input value={item.title} onChange={(event) => onChange({ title: event.target.value })} /></label><label>Category<input value={item.category} onChange={(event) => onChange({ category: event.target.value })} /></label><label>Status<select value={item.status} disabled={item.userAdded || !item.evidence || !original.includes(item.evidence)} onChange={(event) => onChange({ status: event.target.value as Requirement["status"] })}><option value="confirmed" disabled={!canConfirm}>Confirmed</option><option value="unclear">Unclear</option></select></label><label>Why it matters<textarea value={item.reason} onChange={(event) => onChange({ reason: event.target.value })} rows={2} /></label>{item.status === "unclear" && <label>Suggested clarification<textarea value={item.suggestedClarification} onChange={(event) => onChange({ suggestedClarification: event.target.value })} rows={2} /></label>}<div className="edit-footer"><span>Exact client quote stays locked. Unsupported or manual items cannot be marked confirmed.</span><button className="button button-small secondary" onClick={() => setEditing(false)}>Done</button></div></div>}
    <div ref={quoteRef} />
  </article>;
}
function MissingCard({ item, onChange, onDelete }: { item: MissingDecision; onChange: (patch: Partial<MissingDecision>) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  return <article className="requirement-card req-missing"><div className="requirement-card-main"><div className="status-icon red-bg"><X size={12} /></div><div className="requirement-body"><div className="requirement-title-row"><strong>{item.title}</strong><span className="category-chip">{item.category}</span>{item.manual && <span className="manual-chip">MANUAL</span>}</div><div className="missing-provenance"><Flag size={12} /> Not mentioned — no quote is claimed.</div><p className="requirement-reason">{item.reason}</p><div className="clarify-callout"><span><CircleHelp size={13} /> Suggested question</span><p>{item.suggestedQuestion}</p></div></div><div className="requirement-actions"><button className="icon-btn" title="Edit missing decision" onClick={() => setEditing(!editing)}><Pencil size={14} /></button><button className="icon-btn" title="Delete missing decision" onClick={onDelete}><Trash2 size={14} /></button></div></div>{editing && <div className="inline-edit-form"><label>Decision<input value={item.title} onChange={(event) => onChange({ title: event.target.value })} /></label><label>Category<input value={item.category} onChange={(event) => onChange({ category: event.target.value })} /></label><label>Why it matters<textarea value={item.reason} onChange={(event) => onChange({ reason: event.target.value })} rows={2} /></label><label>Suggested question<textarea value={item.suggestedQuestion} onChange={(event) => onChange({ suggestedQuestion: event.target.value })} rows={2} /></label><div className="edit-footer"><span>Missing decisions have no client quote.</span><button className="button button-small secondary" onClick={() => setEditing(false)}>Done</button></div></div>}</article>;
}
function OriginalMessage({ project, onNotice }: { project: ProjectBrief; onNotice: (message: string) => void }) {
  const [copied, setCopied] = useState(false);
  const refs = project.analysis.requirements.filter((item) => item.evidence && project.originalMessage.includes(item.evidence)).map((item) => item.evidence);
  const unique = [...new Set(refs)].sort((a, b) => b.length - a.length);
  const ranges: { start: number; end: number; text: string; status: string; id: string }[] = [];
  for (const quote of unique) {
    const index = project.originalMessage.indexOf(quote);
    if (index < 0 || ranges.some((r) => index < r.end && index + quote.length > r.start)) continue;
    const requirement = project.analysis.requirements.find((item) => item.evidence === quote);
    if (requirement) ranges.push({ start: index, end: index + quote.length, text: quote, status: requirement.status, id: requirement.id });
  }
  ranges.sort((a, b) => a.start - b.start);
  let cursor = 0;
  const chunks = ranges.map((range) => {
    const before = project.originalMessage.slice(cursor, range.start);
    cursor = range.end;
    return <span key={range.id}>{before}<mark id={`quote-${range.id}`} className={`source-highlight highlight-${range.status}`}>{range.text}</mark></span>;
  });
  const tail = project.originalMessage.slice(cursor);
  return <aside className="original-panel"><div className="original-panel-head"><div className="original-heading"><span className="original-icon"><MessageCircle size={15} /></span><div><strong>Original message</strong><small>Never modified</small></div></div><button className="icon-btn" title="Copy original message" onClick={() => { void copyText(project.originalMessage).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1800); }).catch(() => onNotice("Clipboard access was unavailable. Select and copy the original message instead.")); }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button></div><div className="source-legend"><span><i className="legend-green" />Confirmed</span><span><i className="legend-yellow" />Unclear</span><span><i className="legend-red" />Missing</span></div><div className="original-message">{chunks}{tail}</div><div className="missing-marker-note"><span className="marker-dash" /> No source text exists for missing decisions.</div>{project.analysis.missingDecisions.slice(0, 5).map((item) => <div className="missing-marker-item" key={item.id}><span className="missing-marker" /><span>{item.title}</span></div>)}{project.analysis.missingDecisions.length > 5 && <small className="missing-more">+ {project.analysis.missingDecisions.length - 5} more missing decisions</small>}<div className="original-panel-bottom"><LockKeyhole size={13} /> Original source kept for traceability</div></aside>;
}

function Checklist({ project, update, onNotice }: { project: ProjectBrief; update: (change: (project: ProjectBrief) => ProjectBrief) => void; onNotice: (message: string) => void }) {
  const [filter, setFilter] = useState<"all" | "confirmed" | "pending" | "completed">("all");
  const tasks = project.tasks.filter((task) => filter === "all" || (filter === "confirmed" ? task.status === "confirmed" : filter === "pending" ? task.status === "pending" && !task.completed : task.completed));
  function editTask(id: string, patch: Partial<ChecklistTask>) { update((p) => ({ ...p, tasks: p.tasks.map((t) => t.id === id ? { ...t, ...patch } : t) })); }
  function addTask() {
    const title = window.prompt("What task should be added?");
    if (!title?.trim()) return;
    update((p) => ({ ...p, tasks: [...p.tasks, { id: uid(), title: title.trim(), status: "pending", completed: false, manual: true }] }));
    onNotice("Proposed task added. It is not marked as client-confirmed.");
  }
  return <div className="tab-content"><div className="analysis-toolbar"><div><h2>Deliverables checklist</h2><p>Agreed deliverables and proposed tasks stay clearly separate.</p></div><button className="button secondary button-small" onClick={addTask}><Plus size={14} /> Add task</button></div><div className="checklist-summary"><span><i className="legend-green" />Confirmed deliverables</span><span><i className="legend-yellow" />Proposed / pending confirmation</span></div><div className="checklist-toolbar"><span>{project.tasks.filter((t) => t.completed).length} of {project.tasks.length} complete</span><select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} aria-label="Filter checklist">{["all", "confirmed", "pending", "completed"].map((item) => <option key={item} value={item}>{item === "all" ? "All tasks" : item[0].toUpperCase() + item.slice(1)}</option>)}</select></div>{tasks.length === 0 ? <div className="section-empty">Nothing here yet. Add a task or choose a different filter.</div> : <div className="task-list">{tasks.map((task) => <div className={`task-row ${task.completed ? "task-complete" : ""}`} key={task.id}><button className={`task-check ${task.completed ? "task-checked" : ""}`} onClick={() => editTask(task.id, { completed: !task.completed })} aria-label={task.completed ? "Mark incomplete" : "Mark complete"}>{task.completed && <Check size={13} />}</button><input value={task.title} onChange={(event) => editTask(task.id, { title: event.target.value })} aria-label="Checklist task title" /><select className={`task-status ${task.status}`} value={task.status} onChange={(event) => editTask(task.id, { status: event.target.value as ChecklistTask["status"], manual: true })} aria-label="Deliverable confirmation status"><option value="confirmed">Confirmed</option><option value="pending">Pending confirmation</option></select>{task.manual && <span className="manual-chip">MANUAL</span>}<button className="icon-btn" title="Delete task" onClick={() => update((p) => ({ ...p, tasks: p.tasks.filter((t) => t.id !== task.id) }))}><Trash2 size={14} /></button></div>)}</div>}</div>;
}

function PrintBrief({ project }: { project: ProjectBrief }) {
  const { analysis } = project;
  const score = completeness(analysis);
  return <article className="print-document">
    <header className="print-brand"><span className="brand-mark"><FileCheck2 size={17} /></span><strong>briefready<span className="brand-dot">.</span></strong><span>MAKE THE BRIEF MAKE SENSE</span><small>{analysis.sample ? "SAMPLE RESULTS" : "PROJECT BRIEF"}</small></header>
    <div className="print-date">Prepared {formatDate(project.updatedAt)}</div>
    <h1>{project.name}</h1>
    <p className="print-overview">{project.sections["Overview"] || analysis.projectOverview}</p>
    <div className="print-score"><strong>Information completeness: {score.percent}%</strong><span>{score.clear} of {score.total} decision areas explicitly confirmed · This does not guarantee project readiness.</span></div>
    <section className="print-section">
      <h2>Project brief</h2>
      {Object.entries(project.sections).map(([title, content]) => <div className="print-brief-section" key={title}><h3>{title}</h3><p>{content}</p></div>)}
    </section>
    <section className="print-section">
      <h2>Requirement analysis</h2>
      {analysis.requirements.map((requirement) => <div className={`print-requirement print-${requirement.status}`} key={requirement.id}><h3>{requirement.title} <small>{requirement.status} · {requirement.category}</small></h3><blockquote>“{requirement.evidence}”</blockquote><p>{requirement.reason}</p>{requirement.suggestedClarification && <p><strong>Clarify:</strong> {requirement.suggestedClarification}</p>}</div>)}
      {analysis.missingDecisions.map((decision) => <div className="print-requirement print-missing" key={decision.id}><h3>{decision.title} <small>missing · {decision.category}</small></h3><p>{decision.reason}</p><p><strong>Ask:</strong> {decision.suggestedQuestion}</p></div>)}
    </section>
    <section className="print-section"><h2>Deliverables checklist</h2><ul className="print-checklist">{project.tasks.map((task) => <li key={task.id}><span>{task.completed ? "✓" : "○"}</span><strong>{task.status === "confirmed" ? "Confirmed" : "Pending confirmation"}</strong> — {task.title}{task.manual && " (manually added)"}</li>)}</ul></section>
    <section className="print-section"><h2>Client questions</h2><ul className="print-checklist">{analysis.clientQuestions.filter((question) => question.selected).map((question) => <li key={question.id}><strong>{question.priority.toUpperCase()}</strong> — {question.question}</li>)}</ul></section>
    <section className="print-section"><h2>Original client message</h2><blockquote className="print-original">{project.originalMessage}</blockquote></section>
    <footer className="print-footer">Original quotes are verified against the client message. Missing items are decisions to confirm, not client statements. Information completeness does not guarantee project readiness.</footer>
  </article>;
}

function Questions({ project, update, onNotice }: { project: ProjectBrief; update: (change: (project: ProjectBrief) => ProjectBrief) => void; onNotice: (message: string) => void }) {
  const [filter, setFilter] = useState<"all" | Priority>("all");
  const questions = project.analysis.clientQuestions;
  function editQuestion(id: string, patch: Partial<ClientQuestion>) {
    update((p) => ({ ...p, analysis: { ...p.analysis, clientQuestions: p.analysis.clientQuestions.map((q) => q.id === id ? { ...q, ...patch } : q) } }));
  }
  function moveQuestion(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= questions.length) return;
    const list = [...questions]; [list[index], list[next]] = [list[next], list[index]];
    update((p) => ({ ...p, analysis: { ...p.analysis, clientQuestions: list } }));
  }
  function addQuestion() {
    const question: ClientQuestion = { id: uid(), question: "What would you like the client to clarify?", priority: "medium", reason: "Added manually. Please edit this question.", relatedRequirement: "Manual", selected: true, manual: true };
    update((p) => ({ ...p, analysis: { ...p.analysis, clientQuestions: [...p.analysis.clientQuestions, question] } }));
    onNotice("Question added.");
  }
  const selected = questions.filter((q) => q.selected);
  const visibleQuestions = questions.map((question, index) => ({ question, index })).filter(({ question }) => filter === "all" || question.priority === filter);
  const message = selected.length ? `${QUESTION_MESSAGE}\n\n${selected.map((q) => `• ${q.question}`).join("\n")}\n\nThank you!` : QUESTION_MESSAGE;
  async function copyMessage() {
    try { await copyText(message); onNotice("Client message copied to clipboard."); }
    catch { onNotice("Clipboard access was unavailable. Select and copy the message instead."); }
  }
  return <div className="tab-content"><div className="analysis-toolbar"><div><h2>Questions worth asking</h2><p>Choose the questions you want to send. Edit, reorder, or add your own.</p></div><button className="button secondary button-small" onClick={addQuestion}><Plus size={14} /> Add question</button></div><div className="question-priority-key"><span className="priority-high">HIGH <small>Scope · budget · deadline</small></span><span className="priority-medium">MEDIUM <small>Design · content · workflow</small></span><span className="priority-low">LOW <small>Preferences · extra details</small></span><select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} aria-label="Filter questions"><option value="all">All priorities</option><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option></select></div>
    <div className="questions-list">{visibleQuestions.length ? visibleQuestions.map(({ question, index }, position) => <Fragment key={question.id}>{(position === 0 || visibleQuestions[position - 1].question.priority !== question.priority) && <div className={`questions-group-title ${question.priority}`}><span />{question.priority[0].toUpperCase() + question.priority.slice(1)} priority <small>{visibleQuestions.filter((item) => item.question.priority === question.priority).length} questions</small></div>}<article className={`question-card question-${question.priority}`}><label className="question-select"><input type="checkbox" checked={question.selected} onChange={(event) => editQuestion(question.id, { selected: event.target.checked })} aria-label="Select question to send" /></label><div className="question-body"><div className="question-topline"><span className={`priority-badge ${question.priority}`}>{question.priority}</span>{question.manual && <span className="manual-chip">MANUAL</span>}<span className="related-label">Related to: {question.relatedRequirement || "General"}</span></div><textarea value={question.question} onChange={(event) => editQuestion(question.id, { question: event.target.value })} rows={2} aria-label="Client question" /><textarea className="question-reason-edit" value={question.reason} onChange={(event) => editQuestion(question.id, { reason: event.target.value })} rows={2} aria-label="Question reason" /><div className="question-edit-row"><select value={question.priority} onChange={(event) => editQuestion(question.id, { priority: event.target.value as Priority })} aria-label="Question priority"><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option></select><input value={question.relatedRequirement} onChange={(event) => editQuestion(question.id, { relatedRequirement: event.target.value })} aria-label="Related requirement" placeholder="Related requirement" /></div></div><div className="question-controls"><button className="icon-btn" onClick={() => moveQuestion(index, -1)} aria-label="Move question up"><ArrowUp size={14} /></button><button className="icon-btn" onClick={() => moveQuestion(index, 1)} aria-label="Move question down"><ArrowDown size={14} /></button><button className="icon-btn" onClick={() => update((p) => ({ ...p, analysis: { ...p.analysis, clientQuestions: p.analysis.clientQuestions.filter((q) => q.id !== question.id) } }))} aria-label="Delete question"><Trash2 size={14} /></button></div></article></Fragment>) : <div className="section-empty">No questions match this priority. Choose another filter or add a question.</div>}</div>
    <div className="message-generator"><div className="generator-head"><div><div className="generator-label"><Send size={14} /> CLIENT MESSAGE</div><strong>A thoughtful follow-up, ready when you are.</strong></div><span>{selected.length} selected</span></div><textarea value={message} readOnly aria-label="Generated message for client" /><div className="generator-foot"><span>Only selected questions are included.</span><button className="button primary button-small" onClick={() => void copyMessage()}><Copy size={14} /> Copy message</button></div></div>
  </div>;
}

function ClientPreview({ project, onClose, onCopy }: { project: ProjectBrief; onClose: () => void; onCopy: (text: string) => void }) {
  const { analysis } = project;
  const pending = [...analysis.requirements.filter((r) => r.status === "unclear").map((r) => r.title), ...analysis.missingDecisions.map((r) => r.title)];
  const selectedQuestions = analysis.clientQuestions.filter((q) => q.selected);
  const overview = project.sections["Overview"] || analysis.projectOverview;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="client-preview-modal" role="dialog" aria-modal="true" aria-label="Client view preview"><div className="client-preview-top"><div><span className="client-view-badge"><Globe2 size={13} /> LOCAL PREVIEW</span><h2>Client view</h2><p>This is what your client-facing summary could look like.</p></div><button className="icon-btn" onClick={onClose} aria-label="Close client preview"><X size={19} /></button></div><div className="client-preview-content"><div className="client-brand"><span className="brand-mark"><FileCheck2 size={17} /></span><strong>briefready<span className="brand-dot">.</span></strong>{analysis.sample && <span className="sample-pill">SAMPLE</span>}</div><span className="section-kicker">PROJECT SUMMARY</span><h1>{project.name}</h1><p className="client-overview">{overview}</p><div className="client-preview-section"><h3><CheckCircle2 size={16} /> Confirmed requirements</h3>{analysis.requirements.filter((r) => r.status === "confirmed").length ? analysis.requirements.filter((r) => r.status === "confirmed").map((r) => <div className="client-confirmed" key={r.id}><Check size={13} /><div><strong>{r.title}</strong><p>“{r.evidence}”</p></div></div>) : <p>No confirmed requirements yet.</p>}</div><div className="client-preview-section"><h3><CircleHelp size={16} /> Pending clarifications</h3>{pending.length ? <ul>{pending.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul> : <p>No open clarifications.</p>}</div><div className="client-preview-section"><h3><MessageCircle size={16} /> Open questions</h3>{selectedQuestions.length ? selectedQuestions.map((q) => <p className="client-question-line" key={q.id}>{q.question}</p>) : <p>No questions selected to share.</p>}</div><div className="approval-box"><span>APPROVAL</span><p>Please review these requirements and clarifications. We’ll confirm the project scope and next steps once the open questions are resolved.</p><div><span>Client name</span><span>Date</span></div><div className="approval-lines"><i /><i /></div></div><p className="client-preview-foot">This preview is local and is not sent to your client.</p></div><div className="client-preview-actions"><button className="button secondary" onClick={onClose}>Close preview</button><button className="button primary" onClick={() => onCopy(`${project.name}\n\n${overview}\n\nConfirmed requirements:\n${analysis.requirements.filter((r) => r.status === "confirmed").map((r) => `• ${r.title}: “${r.evidence}”`).join("\n") || "None"}\n\nPending clarifications:\n${pending.map((item) => `• ${item}`).join("\n") || "None"}\n\nOpen questions:\n${selectedQuestions.map((q) => `• ${q.question}`).join("\n") || "None"}`)}><Copy size={15} /> Copy client summary</button></div></section></div>;
}

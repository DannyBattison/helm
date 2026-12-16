import { keyboardClick } from '../ui/keyboard';
import { contextWindow, windowLabel } from '@shared/reports';
import React from 'react';
import { useExperience } from '../experience';
import type { Session as S, TranscriptEvent, ModelAlias, PermMode, Effort, MessageImage, Artifact } from '@shared/types';
import { api, platform } from '../api';
import { commandSteps } from '@shared/commandSummary';
import { Cmd, Hl } from '../Hl';
import { highlightBlock, langFromPath, langFromTag } from '../highlight';
import { participants } from '@shared/panel';
import { parseHelmCommand, slashAt, slashMatches, type SlashCommand } from '@shared/slashCommands';
import { backendFor, backendIdOf, agentName, panelBackendId, billingOf, can, clock, elapsed, fmtTokens, modelChoices, modelOptions, prettyModel, runningSubagents, STATUS_LABEL, subagentTree, tilde } from '../lib';
import { go, loadTranscript, setUI, toast, useApp, useMoney, useTranscript, useUI } from '../store';
import { Avatar, Badge, BranchTag, Button, ContextMenu, CopyBox, menuProps, DiffStat, Grip, IconButton, Lightbox, Meter, Select, StatusDot, Tabs, Tooltip, useNarrow, usePaneWidth } from '../ui';
import { QuestionForm } from './QuestionForm';
import { PanelBar, ReplyQuote } from './Panel';
import { Changes } from './Changes';
import { TranscriptList } from './TranscriptList';
import { usePush } from './push';
import { SessionConflicts } from './Review';
import { CodeView } from './CodeView';
import { downloadArtifact, EMBEDDABLE, fmtSize, isPreviewable } from './artifact';
import { PromptPicker } from './PromptPicker';
import { SchedulePrompt } from './SchedulePrompt';
import { AttachmentChips, IMAGE_TYPES, readAttachments, type Draft } from './attach';

const guard = (p: Promise<any>) => p.catch((e: any) => toast({ tone: 'error', title: 'That did not work', description: String(e?.message || e).replace(/^Error invoking remote method '\w+': Error: /, '') }));
const mod = (e: { metaKey: boolean; ctrlKey: boolean }) => (platform() === 'darwin' ? e.metaKey : e.ctrlKey);
const MOD = () => (platform() === 'darwin' ? '⌘' : 'Ctrl+');

const label: React.CSSProperties = { font: '500 12px/1.5 var(--font-sans)', letterSpacing: 'var(--tracking-label)', textTransform: 'uppercase', color: 'var(--text-3)' };
const box: React.CSSProperties = { borderRadius: 'var(--radius-md)', background: 'var(--bg-panel)', boxShadow: 'inset 0 0 0 1px var(--border)', overflow: 'hidden' };

/** Tooltip over a command's summary: each step on its own line when there is more than one (the header may only name three). */
const stepsTip = (cmd: string, summary?: string) => { const steps = commandSteps(cmd); return steps.length > 1 ? steps.map((x, i) => `${i + 1}. ${x}`).join('\n') : summary; };

function SessionHeader({ s, tab, setTab }: { s: S; tab: string; setTab(t: string): void }) {
  const { fmt } = useMoney();
  const app = useApp();
  const experience = useExperience();
  const sub = billingOf(app, s.backend) === 'subscription';
  const push = usePush(s.repoId, s.id);
  const [more, setMore] = React.useState<{ x: number; y: number } | null>(null);
  const phone = useNarrow();
  const narrow = phone || !experience.advanced;
  return (
    <div className="helm-sess-header" style={{ flex: 'none', padding: '14px 20px 0', display: 'flex', flexDirection: 'column', gap: 12, borderBottom: '1px solid var(--border)' }}>
      <div className="helm-sess-head" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <Avatar agent backend={backendIdOf(app, s)} name={s.id} size={26} />
        <div className="helm-sess-title" style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span style={{ font: '600 16px/1.5 var(--font-sans)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={s.task} onDoubleClick={() => setUI({ renaming: s.id })}>{s.customTitle || s.title || s.task}</span>
            <Badge tone={s.status} dot>{STATUS_LABEL[s.status]}</Badge>
            {s.archivedAt ? <Badge>Archived</Badge> : null}
            {s.remoteOwner ? <Badge icon="lock-simple">Read-only · belongs to {s.remoteOwner}</Badge> : null}
            <SessionConflicts s={s} />
            {s.group ? <Badge icon="columns"><a href="#" onClick={(e) => { e.preventDefault(); go({ screen: 'compare', group: s.group! }); }}>Compare runs</a></Badge> : null}
            {s.parentId ? <Badge icon="git-fork">Fork of {s.parentId}</Badge> : null}
            {s.queued ? <Badge icon="hourglass">Queued</Badge> : null}
            {s.queuedMerge ? <Tooltip content={s.queuedMerge.error || 'Merges when the pull request\'s checks pass.'}><Badge tone={s.queuedMerge.error ? 'error' : undefined} icon="git-merge">{s.queuedMerge.error ? 'Merge failed' : 'Merge queued'}</Badge></Tooltip> : null}
            {s.stuck ? <Tooltip content={s.stuck}><Badge tone="attention" icon="warning">Looks stuck</Badge></Tooltip> : null}
          </div>
          <div className="helm-hide-phone" style={{ display: 'flex', alignItems: 'center', gap: 10, font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)', whiteSpace: 'nowrap', overflow: 'hidden' }}>
            {s.free ? <span title={s.worktree} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i className="ph ph-folder" />{tilde(s.worktree, app.home)}</span> : <BranchTag worktree base={s.base.replace(/^origin\//, '')} name={s.branch} />}
            {s.free ? null : <IconButton icon="copy" label="Copy branch name" size="sm" onClick={() => { void navigator.clipboard?.writeText(s.branch); toast({ tone: 'neutral', title: 'Branch name copied' }); }} />}
            <span>{prettyModel(s)}</span><span>·</span><span>started {clock(s.startedAt)}</span><span>·</span><span>{fmtTokens(s.tokens.input + s.tokens.output + s.tokens.cacheRead)} tokens</span>{sub ? null : <><span>·</span><span>{fmt(s.cost)}</span></>}
          </div>
        </div>
        {s.queuedMerge ? <>
          {s.queuedMerge.error ? <Button variant="secondary" icon="arrow-clockwise" onClick={() => guard(api.retryQueuedMerge(s.id))}>Retry merge</Button> : null}
          <Button variant="ghost" onClick={() => guard(api.cancelQueuedMerge(s.id))}>Cancel merge</Button>
        </> : null}
        {s.remoteOwner ? <Tooltip side="bottom" wide content={`Bring this session here and continue it. It becomes read-only on ${s.remoteOwner}, and stops there if it is running.`}><Button variant="primary" icon="hand-grabbing" onClick={() => guard(api.takeControl(s.id))}>Take control</Button></Tooltip> : null}
        {s.queued ? <><Button variant="primary" icon="play" onClick={() => guard(api.startQueued(s.id))}>Start now</Button><Button variant="ghost" onClick={() => guard(api.cancelQueued(s.id))}>Cancel</Button></> : null}
        {s.status === 'idle' && !s.remoteOwner && /^Stopped/.test(s.step) ? <Button variant="secondary" icon="play" onClick={() => guard(api.resumeSession(s.id))}>Resume</Button> : null}
        {s.status === 'working' ? <Tooltip side="bottom" wide content="Halt the agent's current turn but keep the session open, so you can redirect it with a new message.">{narrow ? <IconButton icon="pause" label="Pause" onClick={() => guard(api.interrupt(s.id))} /> : <Button variant="ghost" icon="pause" onClick={() => guard(api.interrupt(s.id))}>Pause</Button>}</Tooltip> : null}
        {!narrow && !s.archivedAt && !s.remoteOwner ? <Tooltip side="bottom" wide content="End the session entirely, discarding any pending prompts. You'd need to Resume to start it again.">{narrow ? <IconButton icon="stop" label="Stop" onClick={() => guard(api.stopSession(s.id))} /> : <Button variant="ghost" icon="stop" onClick={() => guard(api.stopSession(s.id))}>Stop</Button>}</Tooltip> : null}
        {push.commits && !s.worktreeGone ? <span title={push.tip}><Button variant="secondary" icon="cloud-arrow-up" loading={push.busy} onClick={push.push}>Push · {push.commits}</Button></span> : null}
        {!narrow && !s.worktreeGone && !(s.free && !s.free.managed) ? <IconButton icon="clock-counter-clockwise" label="Checkpoints" onClick={() => setUI({ checkpointsOf: s.id })} /> : null}
        {!narrow && s.agentSessionId && can(app, s, 'fork') && !s.worktreeGone && !s.free ? <IconButton icon="git-fork" label="Fork this session" onClick={() => setUI({ forking: { sessionId: s.id, index: null, text: '' } })} /> : null}
        {narrow ? <IconButton icon="dots-three" label="More session actions" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMore({ x: r.left, y: r.bottom }); }} /> : <Button variant="secondary" icon="arrow-square-out" onClick={() => guard(api.openInEditor(s.id))}>Open in editor</Button>}
        {s.free ? <Button variant="secondary" icon="git-diff" disabled={!s.free.managed} title={s.free.managed ? undefined : 'Changes are tracked only in folders helm made'} onClick={() => setTab('changes')}>Changes</Button> : <>
        {s.mergedAt ? <Badge tone="ready">Merged into {s.mergedInto}</Badge> : null}
        </>}
      </div>
      {more ? <ContextMenu {...more} onClose={() => setMore(null)} items={[
        { label: 'Open in editor', icon: 'arrow-square-out', onClick: () => guard(api.openInEditor(s.id)) },
        { label: 'Copy branch name', icon: 'copy', onClick: () => { void navigator.clipboard?.writeText(s.branch); } },
        ...(!s.archivedAt && !s.remoteOwner ? [{ label: 'Stop session', icon: 'stop', onClick: () => guard(api.stopSession(s.id)) }] : []),
        ...(!s.worktreeGone && !(s.free && !s.free.managed) ? [{ label: 'Checkpoints', icon: 'clock-counter-clockwise', onClick: () => setUI({ checkpointsOf: s.id }) }] : []),
        ...(s.agentSessionId && can(app, s, 'fork') && !s.worktreeGone && !s.free ? [{ label: 'Fork this session', icon: 'git-fork', onClick: () => setUI({ forking: { sessionId: s.id, index: null, text: '' } }) }] : [])
      ]} /> : null}
      <Tabs value={tab} onChange={setTab} style={{ borderBottom: 'none', padding: 0 }} tabs={[
        { value: 'conversation', label: 'Conversation', icon: 'chats-circle' },
        ...(!experience.simple || tab === 'code' ? [{ value: 'code', label: 'Code', icon: 'code' }] : []),
        { value: 'changes', label: experience.simple ? 'Review' : 'Changes', icon: 'git-diff', count: s.files }
      ]} />
    </div>
  );
}

const subTone = (st: string) => (st === 'working' ? 'working' : st === 'failed' ? 'error' : 'idle');
const subLabel = (st: string) => (st === 'working' ? 'Running' : st === 'failed' ? 'Failed' : st === 'stopped' ? 'Stopped' : 'Done');

function SubagentTree({ s, selected }: { s: S; selected?: string }) {
  const [all, setAll] = React.useState(false);
  const hidden = (s.subagents || []).filter((a) => a.archived).length;
  const rows = subagentTree(s, all || !!s.subagents.find((a) => a.id === selected && a.archived));
  if (!rows.length && !hidden) return <span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>No subagents in this session.</span>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {rows.map(({ a, depth }) => (
        <div {...keyboardClick} key={a.id} onClick={() => go({ screen: 'session', id: s.id, tab: 'conversation', sub: a.id })} className="helm-row-hover"
          style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 28, padding: '0 6px 0 ' + (6 + depth * 14) + 'px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: selected === a.id ? 'var(--bg-selected)' : undefined }}>
          <StatusDot status={subTone(a.status)} size={7} />
          <span style={{ flex: 1, minWidth: 0, font: '400 12px/1.5 var(--font-sans)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.description}>{a.description}</span>
          <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)', whiteSpace: 'nowrap' }}>{a.tools} tools · {a.status === 'working' ? elapsed(a.startedAt) : elapsed(a.startedAt, a.endedAt)}</span>
        </div>
      ))}
      {hidden ? <Button size="sm" variant="ghost" icon={all ? 'eye-slash' : 'archive'} onClick={() => setAll(!all)}>{all ? 'Hide archived' : `Show ${hidden} archived`}</Button> : null}
    </div>
  );
}

/** A file the agent touched, as a link that opens it in the editor chosen in Settings (helm's own, VS Code, Cursor or Zed), in that session's worktree. */
function FileLink({ session, path, style }: { session?: S | null; path: string; style?: React.CSSProperties }) {
  const [hover, setHover] = React.useState(false);
  const usable = !!session && !session.worktreeGone && !!path && !path.startsWith('..') && !/^([a-zA-Z]:)?[\\/]/.test(path);
  if (!usable) return <span style={style}>{path}</span>;
  return (
    <span role="link" tabIndex={0} title={`Open ${path} in the editor`} onClick={(e) => { e.stopPropagation(); void guard(api.openInEditor(session!.id, path)); }}
      onKeyDown={(e) => { if (e.key === 'Enter') void guard(api.openInEditor(session!.id, path)); }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{ ...style, cursor: 'pointer', color: hover ? 'var(--accent-text, var(--accent))' : style?.color, textDecoration: hover ? 'underline' : 'none', textUnderlineOffset: 2 }}>{path}</span>
  );
}

const FILE_TOOLS = new Set(['Read', 'Edit', 'Write', 'NotebookEdit', 'MultiEdit']);

function ToolRow({ tool, target, meta, session }: { tool: string; target: string; meta: string; session?: S | null }) {
  const icon = ({ Read: 'file-text', Grep: 'magnifying-glass', Glob: 'folders', Bash: 'terminal', Edit: 'pencil-simple', Write: 'file-plus', WebFetch: 'globe', WebSearch: 'globe' } as any)[tool] || 'wrench';
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '16px 56px minmax(0,1fr) auto', gap: 8, alignItems: 'center', height: 26, padding: '0 10px' }}>
      <i className={'ph ph-' + icon} style={{ fontSize: 13, color: 'var(--text-3)' }} />
      <span style={{ font: '500 12px/1.5 var(--font-sans)', color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tool}</span>
      {FILE_TOOLS.has(tool)
        ? <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><FileLink session={session} path={target} style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-1)' }} /></span>
        : <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{target}</span>}
      <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)' }}>{meta}</span>
    </div>
  );
}

const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** A file the agent left for the user: shown in the chat if it is an image, otherwise a download. It lives in the temp folder, so it may be gone by the time an old or archived chat is opened. */
function ArtifactView({ sessionId, name, label, embed }: { sessionId: string; name: string; label: string; embed: boolean }) {
  const [art, setArt] = React.useState<Artifact | null | undefined>(undefined);
  const [zoom, setZoom] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    api.getArtifact(sessionId, name).then((a) => { if (live) setArt(a); }, () => { if (live) setArt(null); });
    return () => { live = false; };
  }, [sessionId, name]);
  const box: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 'var(--radius-md)', boxShadow: 'inset 0 0 0 1px var(--border)', background: 'var(--bg-editor)', maxWidth: '100%' };
  if (art === undefined) return <span style={{ ...box, color: 'var(--text-3)' }}><i className="ph ph-circle-notch" style={{ animation: 'helm-spin .9s linear infinite' }} />{label || name}</span>;
  if (!art) return <span style={{ ...box, color: 'var(--text-3)' }}><i className="ph ph-clock-countdown" />{label || name}: this artifact has expired</span>;
  const download = () => downloadArtifact(art);
  const previewable = isPreviewable(art);
  const lightbox = zoom && previewable ? <Lightbox src={`data:${art.mediaType};base64,${art.data}`} name={art.name} size={fmtSize(art.size)} alt={label || art.name} onDownload={download} onClose={() => setZoom(false)} /> : null;
  const button = <Button size="sm" variant="secondary" icon="download-simple" disabled={art.data == null} title={art.data == null ? 'Too large to download here' : undefined} onClick={download}>Download</Button>;
  if (embed && art.data != null && EMBEDDABLE.test(art.mediaType)) return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start', maxWidth: '100%' }}>
      {lightbox}
      <img onClick={() => setZoom(true)} title="Click to enlarge" src={`data:${art.mediaType};base64,${art.data}`} alt={label || art.name} style={{ cursor: 'zoom-in', maxWidth: '100%', maxHeight: 420, borderRadius: 'var(--radius-md)', boxShadow: 'inset 0 0 0 1px var(--border)', objectFit: 'contain', background: 'var(--bg-editor)' }} />
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)' }}>{art.name} · {fmtSize(art.size)}{button}</span>
    </span>
  );
  return <span style={box}>{lightbox}<i className={'ph ' + (previewable ? 'ph-image' : 'ph-file')} style={{ color: 'var(--text-3)' }} /><span {...(previewable ? keyboardClick : {})} onClick={previewable ? () => setZoom(true) : undefined} title={previewable ? 'Click to preview' : undefined} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: previewable ? 'zoom-in' : undefined }}>{label || art.name}</span><span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)' }}>{fmtSize(art.size)}</span>{button}</span>;
}

/** Paragraphs, bullet and numbered lists, tables, and `inline code`. Enough for agent prose. */
function Rich({ text, sessionId }: { text: string; sessionId?: string }) {
  const inline = (t: string) => t.split(/(`[^`]+`|!?\[[^\]]*\]\(artifact:[^)\s]+\))/g).map((p, i) => { const a = sessionId ? p.match(/^(!?)\[([^\]]*)\]\(artifact:([^)\s]+)\)$/) : null; if (a) return <ArtifactView key={i} sessionId={sessionId!} name={safeDecode(a[3])} label={a[2]} embed={!!a[1]} />; return inlineText(p, i); });
  const inlineText = (p: string, i: number) => (p.startsWith('`') && p.endsWith('`') && p.length > 2 ? <code key={i} style={{ font: 'var(--type-data)', padding: '1px 4px', borderRadius: 3, background: 'var(--bg-active)' }}>{p.slice(1, -1)}</code> : <React.Fragment key={i}>{p.replace(/\*\*([^*]+)\*\*/g, '$1')}</React.Fragment>);
  const blocks: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  let fence: string[] | null = null;
  let fenceTag = '';
  let table: string[] = [];
  const cells = (row: string) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
  const isSep = (row: string) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(row) && row.includes('-');
  const flushTable = () => {
    if (!table.length) return;
    const rows = table; table = [];
    if (rows.length < 2 || !isSep(rows[1])) { para.push(...rows.map((r) => r.trim())); return; }
    const align = cells(rows[1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left') as 'left' | 'right' | 'center');
    const cell: React.CSSProperties = { padding: '4px 10px', borderBottom: '1px solid var(--border-subtle)', verticalAlign: 'top' };
    blocks.push(
      <div key={blocks.length} className="helm-hscroll" style={{ overflowX: 'auto', maxWidth: '100%' }}>
        <table style={{ borderCollapse: 'collapse', font: '400 12.5px/1.5 var(--font-sans)', boxShadow: 'inset 0 0 0 1px var(--border)', borderRadius: 'var(--radius-sm)' }}>
          <thead><tr>{cells(rows[0]).map((c, i) => <th key={i} style={{ ...cell, textAlign: align[i], fontWeight: 600, background: 'var(--bg-raised)', whiteSpace: 'nowrap' }}>{inline(c)}</th>)}</tr></thead>
          <tbody>{rows.slice(2).map((r, ri) => <tr key={ri}>{cells(r).map((c, i) => <td key={i} style={{ ...cell, textAlign: align[i] }}>{inline(c)}</td>)}</tr>)}</tbody>
        </table>
      </div>);
  };
  const codeBlock = (lines: string[], tag: string, key: number) => {
    const hb = highlightBlock(lines.join('\n'), langFromTag(tag));
    const st: React.CSSProperties = { margin: 0, padding: '8px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-editor)', boxShadow: 'inset 0 0 0 1px var(--border-subtle)', font: 'var(--type-data)', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };
    const text = lines.join('\n');
    return <CopyBox key={key} text={text}>{hb ? <pre className="selectable" style={st} dangerouslySetInnerHTML={{ __html: hb.html }} /> : <pre className="selectable" style={st}>{text}</pre>}</CopyBox>;
  };
  const flushPara = () => { if (para.length) { blocks.push(<div key={blocks.length}>{inline(para.join(' '))}</div>); para = []; } };
  const flushList = () => { if (list) { const L = list; blocks.push(React.createElement(L.ordered ? 'ol' : 'ul', { key: blocks.length, style: { margin: 0, paddingLeft: 20, color: 'var(--text-2)' } }, L.items.map((x, i) => <li key={i}>{inline(x)}</li>))); list = null; } };
  for (const line of text.split('\n')) {
    if (line.trim().startsWith('```')) {
      if (fence) { blocks.push(codeBlock(fence, fenceTag, blocks.length)); fence = null; }
      else { flushPara(); flushList(); flushTable(); fence = []; fenceTag = line.trim().slice(3); }
      continue;
    }
    if (fence) { fence.push(line); continue; }
    if (line.trim().startsWith('|')) { flushPara(); flushList(); table.push(line); continue; }
    flushTable();
    const m = line.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/);
    if (m) { flushPara(); const ordered = !!m[2]; if (list && list.ordered !== ordered) flushList(); list = list || { ordered, items: [] }; list.items.push(m[3]); }
    else if (!line.trim()) { flushPara(); flushList(); }
    else { flushList(); para.push(line.trim().replace(/^#+\s*/, '')); }
  }
  if (fence) blocks.push(codeBlock(fence, fenceTag, blocks.length));
  flushTable(); flushPara(); flushList();
  return <>{blocks}</>;
}

/** A command the agent ran. One line, cut short; click it to see the whole command and what it printed. */
/** An edit with its diff. When tool calls are folded, only the header shows until it is opened. */
function EditCard({ m, box, session, fold }: { m: Extract<TranscriptEvent, { k: 'edit' }>; box: React.CSSProperties; session?: S | null; fold: boolean }) {
  const [open, setOpen] = React.useState(!fold);
  return (
    <div style={{ marginLeft: 44, marginRight: 12, ...box }}>
      <div {...(fold ? keyboardClick : {})} onClick={fold ? () => { if (!window.getSelection()?.toString()) setOpen(!open); } : undefined} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 30, padding: '0 10px', borderBottom: open ? '1px solid var(--border-subtle)' : 'none', cursor: fold ? 'pointer' : undefined }}>
        <i className="ph ph-pencil-simple" style={{ fontSize: 13, color: 'var(--text-3)' }} />
        <span style={{ font: '500 12px/1.5 var(--font-sans)', color: 'var(--text-2)' }}>Edit</span>
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><FileLink session={session} path={m.file} style={{ font: '400 12px/1.5 var(--font-mono)' }} /></span>
        <DiffStat additions={m.add} deletions={m.del} />
      </div>
      {open ? <pre className="selectable" style={{ margin: 0, padding: '4px 0', background: 'var(--bg-editor)', font: '400 12px/1.65 var(--font-mono)', overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {m.lines.map(([t, l], i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '24px minmax(0, 1fr)', background: t === '+' ? 'var(--diff-add-bg)' : t === '-' ? 'var(--diff-del-bg)' : 'transparent', color: t === ' ' ? 'var(--text-2)' : 'var(--text-1)' }}>
            <span style={{ textAlign: 'center', color: t === '+' ? 'var(--diff-add-fg)' : t === '-' ? 'var(--diff-del-fg)' : 'var(--text-3)' }}>{t === '-' ? '−' : t}</span><Hl text={l} lang={langFromPath(m.file)} pad="  " />
          </div>
        ))}
      </pre> : null}
    </div>
    );
}

/** Tool calls in one block. When folded, one line says how many and of what, and opens to the rows. */
function ToolsGroup({ items, box, session, fold }: { items: [string, string, string][]; box: React.CSSProperties; session?: S | null; fold: boolean }) {
  const [open, setOpen] = React.useState(!fold);
  const counts = new Map<string, number>();
  for (const t of items) counts.set(t[0], (counts.get(t[0]) || 0) + 1);
  return (
    <div style={{ marginLeft: 44, marginRight: 12, ...box, padding: '3px 0' }}>
      {open ? null : <div {...keyboardClick} onClick={() => setOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 26, padding: '0 10px', cursor: 'pointer', font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-2)' }}><i className="ph ph-caret-right" style={{ fontSize: 12, color: 'var(--text-3)' }} />{items.length} tool {items.length === 1 ? 'call' : 'calls'}<span style={{ color: 'var(--text-3)', font: '400 12px/1.5 var(--font-mono)' }}>{[...counts].map(([k, n]) => n > 1 ? `${k} ×${n}` : k).join(' · ')}</span></div>}
      {open ? items.map((t, i) => <ToolRow key={i} tool={t[0]} target={t[1]} meta={t[2]} session={session} />) : null}
    </div>
  );
}

function BashRow({ m, box }: { m: Extract<TranscriptEvent, { k: 'bash' }>; box: React.CSSProperties }) {
  const [open, setOpen] = React.useState(false);
  const result = m.ok && m.out === '✓' ? '✓ done' : m.out;
  const long = m.cmd.length > (m.summary ? 40 : 80) || m.cmd.includes('\n') || result.length > 40 || result.includes('\n');
  return (
    <div style={{ marginLeft: 44, marginRight: 12, ...box }}>
      <div {...(long ? keyboardClick : {})} onClick={long ? () => { if (!window.getSelection()?.toString()) setOpen(!open); } : undefined} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 30, padding: '0 10px', background: 'var(--bg-editor)', cursor: long ? 'pointer' : undefined }}>
        <i className="ph ph-terminal" style={{ fontSize: 13, color: 'var(--text-3)' }} />
        {m.summary ? <span style={{ font: '500 12px/1.5 var(--font-sans)', color: 'var(--text-1)', flex: 'none', maxWidth: '45%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={stepsTip(m.cmd, m.summary)}>{m.summary}</span> : null}
        <span className="selectable" style={{ font: '400 12px/1.5 var(--font-mono)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span style={{ color: 'var(--text-3)' }}>$ </span><Hl text={m.cmd.split('\n')[0]} lang="bash" />{m.cmd.includes('\n') ? <span style={{ color: 'var(--text-3)' }}> …</span> : null}</span>
        {m.done ? <span style={{ font: '400 12px/1.5 var(--font-mono)', color: m.ok ? 'var(--diff-add-fg)' : 'var(--diff-del-fg)', maxWidth: 260, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{result.split('\n')[0]}</span>
          : <i className="ph ph-circle-notch" style={{ fontSize: 13, color: 'var(--status-working-text)', animation: 'helm-spin .9s linear infinite' }} />}
        <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)' }}>{m.meta}</span>
        {long ? <i className={'ph ph-caret-' + (open ? 'up' : 'down')} aria-label={open ? 'Collapse' : 'Show the full command'} style={{ fontSize: 12, color: 'var(--text-3)' }} /> : null}
      </div>
      {open ? (
        <div style={{ borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-editor)', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <CopyBox text={m.cmd}><pre className="selectable" style={{ margin: 0, font: '400 12px/1.5 var(--font-mono)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Cmd text={m.cmd} /></pre></CopyBox>
          {m.done && result && result !== '✓ done' ? <pre className="selectable" style={{ margin: 0, font: '400 12px/1.5 var(--font-mono)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: m.ok ? 'var(--text-2)' : 'var(--diff-del-fg)', maxHeight: 320, overflow: 'auto' }}>{result}</pre> : null}
        </div>
      ) : null}
    </div>
  );
}

function TranscriptItemView({ m, s, index, onDeny }: { m: TranscriptEvent; s: S; index?: number; onDeny(): void }) {
  const app = useApp();
  const [hover, setHover] = React.useState(false);
  const [menu, setMenu] = React.useState<{ x: number; y: number } | null>(null);
  if (m.k === 'subagent') return (
    <div style={{ marginLeft: 44, marginRight: 12, ...box }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 34, padding: '4px 10px' }}>
        <i className="ph ph-tree-structure" style={{ fontSize: 14, color: 'var(--accent-text)' }} />
        <span style={{ font: '500 12px/1.5 var(--font-sans)', color: 'var(--text-2)' }}>Subagent</span>
        <Badge mono>{m.agentType}</Badge>
        <span style={{ font: '500 12.5px/1.5 var(--font-sans)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.description}</span>
        {m.status === 'working' ? <i className="ph ph-circle-notch" style={{ fontSize: 13, color: 'var(--status-working-text)', animation: 'helm-spin .9s linear infinite' }} /> : null}
        <Badge tone={subTone(m.status) as any} dot>{subLabel(m.status)}</Badge>
        <Button size="sm" variant="ghost" iconRight="arrow-right" onClick={() => go({ screen: 'session', id: s.id, tab: 'conversation', sub: m.id })}>Transcript</Button>
      </div>
      {m.summary && m.status !== 'working' && !s.subagents.find((x) => x.id === m.id)?.archived ? <div className="selectable" style={{ padding: '8px 12px 10px', borderTop: '1px solid var(--border-subtle)', font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-2)', whiteSpace: 'pre-wrap' }}>{m.summary}</div> : null}
    </div>
  );
  if (m.k === 'user') return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} style={{ position: 'relative', display: 'flex', gap: 10, ...(!m.from ? { background: 'var(--bg-selected)', borderRadius: 'var(--radius-md)', padding: '10px 12px', boxShadow: 'inset 0 0 0 1px var(--border)' } : null) }}>
      <Avatar agent={!!m.from} name={m.from || app.user?.login || 'you'} src={m.from ? undefined : app.user?.avatar || undefined} size={22} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ font: m.from ? '500 12px/1.5 var(--font-mono)' : '500 12px/1.5 var(--font-sans)' }}>{m.from ? m.from + ' → subagent' : app.user?.login || 'you'} {m.t || m.at ? <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)', marginLeft: 6 }}>{clock(m.t || m.at!)}</span> : null}</span>
        {m.re ? <ReplyQuote re={m.re} sessionId={s?.id} /> : null}
        {m.to?.length ? <span style={{ font: '500 12px/1.5 var(--font-mono)', color: 'var(--accent-text)' }}>→ {m.to.map((n) => '@' + n).join(' ')}</span> : null}
        <div className="selectable" style={{ font: '400 13px/1.55 var(--font-sans)', color: 'var(--text-1)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</div>
        {hover && s && !m.from && !s.worktreeGone && index != null ? (
          <div style={{ position: 'absolute', top: 6, right: 8, display: 'flex', gap: 2, background: 'var(--bg-overlay)', borderRadius: 'var(--radius-sm)', boxShadow: 'var(--shadow-popover)', padding: 2 }}>
            <Button size="sm" variant="ghost" icon="copy" onClick={() => { void navigator.clipboard?.writeText(m.text); toast({ tone: 'neutral', title: 'Message copied' }); }}>Copy</Button>
            {m.cp && !(s.free && !s.free.managed) ? <Button size="sm" variant="ghost" icon="clock-counter-clockwise" onClick={() => setUI({ restoring: { sessionId: s.id, n: m.cp!, label: 'Before: ' + m.text } })}>Restore</Button> : null}
            {s.free ? null : <Button size="sm" variant="ghost" icon="bookmark-simple" title={`Add this to ${(s.backend || 'claude') === 'codex' ? 'AGENTS.md' : 'CLAUDE.md'} so later sessions know it`} onClick={() => setUI({ remembering: { repoId: s.repoId, text: m.text, agent: s.backend || 'claude' } })}>Remember</Button>}
            {s.agentSessionId && can(app, s, 'fork') && !s.free ? <Button size="sm" variant="ghost" icon="git-fork" onClick={() => setUI({ forking: { sessionId: s.id, index, text: m.text } })}>Fork</Button> : null}
          </div>
        ) : null}
        {m.images?.length ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{m.images.map((im, i) => <img key={i} src={`data:${im.mediaType};base64,${im.data}`} alt={im.name || 'attached image'} title={im.name} style={{ maxWidth: 260, maxHeight: 180, borderRadius: 'var(--radius-md)', boxShadow: 'inset 0 0 0 1px var(--border)', objectFit: 'contain', background: 'var(--bg-editor)' }} />)}</div> : null}
      </div>
    </div>
  );
  // Same padding as your own messages, so the text of every message starts and ends at the same place.
  if (m.k === 'agent') {
    // In a session with several agents, whose message it is, and a right-click menu to answer that agent alone.
    const who = s?.panel ? m.from ?? s.panel.owner : undefined;
    return (
    <div {...(who && index != null && !s.worktreeGone ? menuProps((e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }) : {})} style={{ display: 'flex', gap: 10, padding: '10px 12px' }}>
      <Avatar agent backend={who ? panelBackendId(app, s, who) : backendIdOf(app, s)} name={who ? '@' + who : agentName(app, s || {})} size={22} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {m.re ? <ReplyQuote re={m.re} sessionId={s?.id} /> : null}
        <span style={{ font: who ? '500 12px/1.5 var(--font-mono)' : '500 12px/1.5 var(--font-sans)' }}>{who ? '@' + who : agentName(app, s || {})}{who && who === s.panel!.owner ? <span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)', marginLeft: 6 }}>owner</span> : null} {m.at ? <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)', marginLeft: 6 }}>{clock(m.at)}</span> : null}</span>
        <div className="selectable" style={{ font: '400 13px/1.6 var(--font-sans)', color: 'var(--text-1)', display: 'flex', flexDirection: 'column', gap: 6, wordBreak: 'break-word' }}><Rich text={m.text} sessionId={s?.id} /></div>
      </div>
      {menu && who ? <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
        { label: `Reply to @${who}`, icon: 'arrow-bend-up-left', onClick: () => { setUI({ replying: { sessionId: s.id, re: { index: index!, who, snippet: m.text.replace(/\s+/g, ' ').trim().slice(0, 120) } } }); } },
        { label: 'Copy message', icon: 'copy', onClick: () => void navigator.clipboard?.writeText(m.text) }
      ]} /> : null}
    </div>
    );
  }
  if (m.k === 'tools') return <ToolsGroup items={m.items} box={box} session={s} fold={app.settings.collapseTools} />;
  if (m.k === 'edit') return <EditCard m={m} box={box} session={s} fold={app.settings.collapseTools} />;
  if (m.k === 'bash') return <BashRow m={m} box={box} />;
  if (m.k === 'commit') return (
    <div style={{ marginLeft: 44, marginRight: 12, display: 'flex', alignItems: 'center', gap: 8, font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-2)' }}>
      <i className="ph ph-git-commit" style={{ fontSize: 15, color: 'var(--text-1)' }} />
      Committed <BranchTag kind="commit" name={m.hash} /> <span style={{ color: 'var(--text-1)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.msg}</span>
      <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)', marginLeft: 'auto' }}>{clock(m.t)}</span>
    </div>
  );
  if (m.k === 'note' && m.rule) return (
    <div role="separator" style={{ marginLeft: 44, marginRight: 12, display: 'flex', alignItems: 'center', gap: 10, font: '400 12px/1.45 var(--font-sans)', color: 'var(--text-3)' }}>
      <span style={{ flex: 1, height: 1, background: 'var(--border)' }} /><span className="selectable">{m.text}</span><span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
    </div>
  );
  if (m.k === 'note') return (
    <div style={{ marginLeft: 44, marginRight: 12, display: 'flex', alignItems: 'flex-start', gap: 8, font: '400 12px/1.45 var(--font-sans)', color: m.tone === 'error' ? 'var(--status-error-text)' : m.tone === 'attention' ? 'var(--status-attention-text)' : 'var(--text-3)' }}>
      <i className={'ph-fill ph-' + (m.tone === 'error' ? 'warning-circle' : 'info')} style={{ fontSize: 14, marginTop: 1 }} /><span className="selectable">{m.text}</span>
    </div>
  );
  const live = !!s && s.ask?.id === (m as any).askId;
  const restarted = live && !!s?.ask?.orphaned;
  const expired = (what: string) => (
    <div style={{ marginLeft: 44, marginRight: 12, display: 'flex', alignItems: 'center', gap: 8, font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)', minWidth: 0 }}>
      <i className="ph ph-clock-countdown" style={{ fontSize: 14 }} />No longer waiting: {what}
    </div>
  );
  if (m.k === 'permission') {
    if (!m.resolved && !live) return expired(m.cmd.length > 70 ? m.cmd.slice(0, 70) + '…' : m.cmd);
    if (m.resolved) return (
      <div style={{ marginLeft: 44, marginRight: 12, display: 'flex', alignItems: 'center', gap: 8, font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)', minWidth: 0 }}>
        <i className={'ph-fill ph-' + (m.resolved === 'denied' ? 'x-circle' : 'check-circle')} style={{ fontSize: 14, color: m.resolved === 'denied' ? 'var(--status-error)' : 'var(--status-ready)' }} />
        {m.resolved === 'denied' ? 'Denied' : m.resolved === 'always' ? 'Always allowed' : 'Approved'}
        <code style={{ font: 'var(--type-data)', color: 'var(--text-2)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.cmd}</code>
      </div>
    );
    const isCmd = m.tool === 'Bash' || m.tool === 'PowerShell';
    return (
      <div style={{ marginLeft: 44, marginRight: 12, borderRadius: 'var(--radius-md)', background: 'var(--status-attention-bg)', boxShadow: 'inset 0 0 0 1px var(--status-attention)', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, font: '600 13px/1.5 var(--font-sans)', color: 'var(--status-attention-text)' }}><i className="ph-fill ph-shield-warning" style={{ fontSize: 15 }} />{isCmd ? <><span title={stepsTip(m.cmd, m.summary)}>{m.summary || 'Run a command'}</span><span style={{ fontWeight: 400, color: 'var(--text-2)' }}> · needs your permission</span></> : m.tool === 'ExitPlanMode' ? 'Plan ready for approval' : 'Permission needed'}</div>
        <CopyBox text={m.cmd}>        <code className="selectable" style={{ font: 'var(--type-code)', padding: '6px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-editor)', color: 'var(--text-1)', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{isCmd ? <><span style={{ color: 'var(--text-3)' }}>$ </span><Cmd text={m.cmd} /></> : m.cmd}</code></CopyBox>
        <div style={{ font: '400 12px/1.45 var(--font-sans)', color: 'var(--text-2)' }}>{m.why}</div>
        {restarted ? <div style={{ font: '400 12px/1.45 var(--font-sans)', color: 'var(--text-2)' }}>helm was restarted while this waited. Approving starts the session again and has the agent run it.</div> : null}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Button size="sm" variant="primary" kbd={MOD() + '↵'} onClick={() => guard(api.resolveAsk(s.id, m.askId, { decision: 'approve' }))}>Approve once</Button>
          {m.pattern ? <Button size="sm" onClick={() => guard(api.resolveAsk(s.id, m.askId, { decision: 'always' }))}>Always allow <span style={{ font: '400 12px var(--font-mono)', color: 'var(--text-3)' }}>{m.pattern}</span></Button> : null}
          <Button size="sm" variant="ghost" onClick={() => { void guard(api.resolveAsk(s.id, m.askId, { decision: 'deny' })); onDeny(); }}>Deny and explain</Button>
        </div>
      </div>
    );
  }
  if (m.k === 'question') {
    const q = m.questions[0];
    if (!m.answered && !live) return expired(q?.question || 'question');
    return (
      <div style={{ marginLeft: 44, marginRight: 12, borderRadius: 'var(--radius-md)', background: 'var(--status-attention-bg)', boxShadow: 'inset 0 0 0 1px var(--status-attention)', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, font: '600 13px/1.5 var(--font-sans)', color: 'var(--status-attention-text)' }}><i className="ph-fill ph-question" style={{ fontSize: 15 }} />{m.questions.length === 1 ? q?.header || 'Question from the agent' : `${m.questions.length} questions from the agent`}</div>
        {m.questions.length === 1 ? <div className="selectable" style={{ font: '500 13px/1.45 var(--font-sans)' }}>{q?.question}</div> : null}
        {m.answered ? <div style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-2)' }}>Answered: <b style={{ fontWeight: 500, color: 'var(--text-1)' }}>{m.answered}</b></div> : <>
          <QuestionForm questions={m.questions} onSubmit={(answers) => guard(api.resolveAsk(s.id, m.askId, { answers }))} />
          <div style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>Or type your own answer below.</div>
        </>}
      </div>
    );
  }
  return null;
}

/** Re-renders only when its event changes, or the pending request it may be showing does. */
export const TranscriptItem = React.memo(TranscriptItemView, (a, b) => a.m === b.m && a.index === b.index && a.s?.worktreeGone === b.s?.worktreeGone && a.s?.ask?.id === b.s?.ask?.id && a.s?.ask?.orphaned === b.s?.ask?.orphaned);

const gone: React.CSSProperties = { font: '400 13px/1.5 var(--font-sans)', color: 'var(--text-3)', textAlign: 'center', display: 'grid', placeItems: 'center' };

// Drafts and sent messages are kept per session for as long as helm is open, so switching away never loses what you were typing
// and the up arrow can bring back the last thing you said.
const drafts = new Map<string, string>();
const sent = new Map<string, string[]>();

const EFFORTS: { value: string; label: string }[] = [
  { value: 'default', label: 'Default effort' }, { value: 'low', label: 'Effort: Low' }, { value: 'medium', label: 'Effort: Medium' },
  { value: 'high', label: 'Effort: High' }, { value: 'xhigh', label: 'Effort: Extra high' }, { value: 'max', label: 'Effort: Max' }
];

/** Files whose path contains the letters you typed, in order, best matches first. */
function matchFiles(files: string[], q: string): string[] {
  const needle = q.toLowerCase();
  if (!needle) return files.slice(0, 8);
  const scored: [number, string][] = [];
  for (const f of files) {
    const l = f.toLowerCase();
    const base = l.slice(l.lastIndexOf('/') + 1);
    let score = -1;
    if (base.startsWith(needle)) score = 0;
    else if (base.includes(needle)) score = 1;
    else if (l.includes(needle)) score = 2;
    else {
      let i = 0;
      for (const ch of l) if (ch === needle[i]) i++;
      if (i === needle.length) score = 3;
    }
    if (score >= 0) scored.push([score * 1000 + f.length, f]);
  }
  return scored.sort((x, y) => x[0] - y[0]).slice(0, 8).map((x) => x[1]);
}

function Composer({ s, inputRef }: { s: S; inputRef: React.RefObject<HTMLTextAreaElement> }) {
  const app = useApp();
  const experience = useExperience();
  const narrow = useNarrow(1100);
  // A short touch screen (a folded dual-screen phone): the composer gives up lines to the transcript.
  const short = useMedia('(pointer: coarse) and (max-height: 800px)');
  const [text, setTextState] = React.useState(drafts.get(s.id) || '');
  const [images, setImages] = React.useState<Draft[]>([]);
  const [focused, setFocused] = React.useState(false);
  const [over, setOver] = React.useState(false);
  const [mention, setMention] = React.useState<{ at: number; q: string } | null>(null);
  const [hi, setHi] = React.useState(0);
  const [slash, setSlash] = React.useState<string | null>(null);
  const [scheduleNow, setScheduleNow] = React.useState(0);
  const files = React.useRef<string[] | null>(null);
  const histPos = React.useRef(-1);
  const picker = React.useRef<HTMLInputElement>(null);
  const working = s.status === 'working';
  const replying = useUI((u) => (u.replying?.sessionId === s.id ? u.replying.re : null));
  const enterSends = useApp().settings.sendKey === 'enter';
  const interruptKey = useApp().settings.interruptKey;
  const setText = (t: string) => { drafts.set(s.id, t); setTextState(t); };

  React.useEffect(() => { setTextState(drafts.get(s.id) || ''); setImages([]); setMention(null); setSlash(null); histPos.current = -1; files.current = null; }, [s.id]);
  // Grow with the text, up to about nine lines, then scroll.
  React.useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, short ? 96 : 200) + 'px';
  }, [text, short]);

  // Helm's own slash commands do their thing here and never reach the agent.
  const runCommand = (cmd: SlashCommand, arg: string) => {
    switch (cmd.name) {
      case 'agent': setUI({ addingAgent: s.id }); break;
      case 'schedule': setScheduleNow((n) => n + 1); break;
      case 'plan': void guard(api.setSessionPermMode(s.id, 'plan')); toast({ tone: 'neutral', title: 'Plan only' }); break;
      case 'rename': setUI({ renaming: s.id }); break;
      case 'checkpoints': setUI({ checkpointsOf: s.id }); break;
      case 'interrupt': void guard(api.interrupt(s.id)); break;
      case 'notify': {
        const v = arg.toLowerCase();
        if (v !== 'all' && v !== 'attention' && v !== 'off') { toast({ tone: 'error', title: 'Use /notify all, attention or off' }); return; }
        void guard(api.updateSettings({ notifyRepo: { ...app.settings.notifyRepo, [s.repoId]: v } }));
        toast({ tone: 'neutral', title: 'Notifications for this repository: ' + (v === 'all' ? 'everything' : v === 'attention' ? 'only things that need you' : 'nothing') });
        break;
      }
    }
    // /schedule keeps what followed it: that is the prompt to schedule.
    setText(cmd.name === 'schedule' ? arg : ''); setSlash(null);
  };

  const send = () => {
    const t = text.trim();
    if (!t && !images.length) return;
    const helmCmd = images.length ? null : parseHelmCommand(t);
    if (helmCmd) { runCommand(helmCmd.cmd, helmCmd.arg); return; }
    sent.set(s.id, [...(sent.get(s.id) || []), t].slice(-50));
    histPos.current = -1;
    const pics = images.map(({ mediaType, data, name }) => ({ mediaType, data, name }));
    setText(''); setImages([]); setMention(null);
    const opts = s.panel && replying ? { to: replying.who === 'you' ? undefined : [replying.who], re: replying } : undefined;
    setUI({ replying: null });
    void guard(api.sendMessage(s.id, t, pics.length ? pics : undefined, opts));
  };

  const addImages = async (list: File[]) => { const d = await readAttachments(list, images.length); if (d.length) setImages((cur) => [...cur, ...d]); };

  // The @word under the caret, if any: it opens the file list.
  const track = (value: string, caret: number) => {
    const sl = slashAt(value, caret);
    setSlash(sl);
    if (sl !== null) { setMention(null); setHi(0); return; }
    const m = /(^|\s)@([^\s@]*)$/.exec(value.slice(0, caret));
    if (!m) { setMention(null); return; }
    setMention({ at: caret - m[2].length - 1, q: m[2] });
    setHi(0);
    if (!files.current) { files.current = []; api.listFiles(s.id).then((l) => { files.current = l; setMention((x) => (x ? { ...x } : x)); }).catch(() => { files.current = null; }); }
  };
  const matches = mention ? matchFiles(files.current || [], mention.q) : [];
  // In a session with several agents the @ list starts with them.
  const people = mention && s.panel ? ['all', ...participants(s.panel)].filter((n) => n.startsWith(mention.q.toLowerCase())) : [];
  const entries = [...people.map((v) => ({ who: true, v })), ...matches.map((v) => ({ who: false, v }))];
  const commands = slash !== null ? slashMatches(slash, s.backend, backendFor(app, s.backend)?.capabilities, !!s.panel, s.agentCommands) : [];
  const pickCommand = (c: SlashCommand) => {
    setSlash(null);
    if (c.kind === 'helm' && !c.arg) { runCommand(c, ''); return; }
    const next = '/' + c.name + ' ';
    setText(next);
    requestAnimationFrame(() => { const el = inputRef.current; el?.focus(); el?.setSelectionRange(next.length, next.length); });
  };
  const pick = (path: string) => {
    if (!mention) return;
    const el = inputRef.current;
    const caret = el ? el.selectionStart : text.length;
    const next = text.slice(0, mention.at) + '@' + path + ' ' + text.slice(caret);
    setText(next);
    setMention(null);
    requestAnimationFrame(() => { el?.focus(); const p = mention.at + path.length + 2; el?.setSelectionRange(p, p); });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slash !== null && commands.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % commands.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + commands.length) % commands.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickCommand(commands[Math.min(hi, commands.length - 1)]); return; }
    }
    if (slash !== null && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setSlash(null); return; }
    if (mention && entries.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % entries.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + entries.length) % entries.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(entries[hi].v); return; }
    }
    if (mention && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setMention(null); return; }
    // Which key sends is a setting: Enter (Shift+Enter for a new line), or Ctrl/Cmd+Enter (Enter for a new line). Ctrl/Cmd+Enter always sends.
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && (mod(e) || (enterSends && !e.shiftKey))) { e.preventDefault(); send(); return; }
    // Up and down walk through what you sent before, when the caret is at the very start or end of the text.
    const past = sent.get(s.id) || [];
    const el = e.currentTarget;
    if (e.key === 'ArrowUp' && past.length && el.selectionStart === 0 && el.selectionEnd === 0 && (text === '' || histPos.current >= 0)) {
      e.preventDefault();
      histPos.current = Math.min(histPos.current + 1, past.length - 1);
      setText(past[past.length - 1 - histPos.current]);
    } else if (e.key === 'ArrowDown' && histPos.current >= 0 && el.selectionStart === text.length) {
      e.preventDefault();
      histPos.current -= 1;
      setText(histPos.current < 0 ? '' : past[past.length - 1 - histPos.current]);
    }
  };

  const placeholder = s.ask?.type === 'question' ? 'Type your answer' : s.ask ? 'Tell the agent what to do instead, or approve above' : working ? 'Add guidance while it works' + (interruptKey === 'esc' ? ', or press Esc to interrupt' : interruptKey === 'double-esc' ? ', or press Esc twice to interrupt' : '') : 'Reply to ' + (s.customTitle || s.title || s.id) + '. / for commands, @ mentions ' + (s.panel ? 'an agent or a file' : 'a file') + ', and you can paste or drop images';
  const ctxWindow = contextWindow(s);
  const ctxLabel = windowLabel(ctxWindow);
  const ctxPct = Math.round((s.ctx / ctxWindow) * 100);
  return (
    <div style={{ flex: 'none', padding: '0 20px 16px' }}>
      <PanelBar s={s} onMention={(n) => { const el = inputRef.current; const pre = text && !/\s$/.test(text) ? text + ' ' : text; setText(pre + '@' + n + ' '); requestAnimationFrame(() => el?.focus()); }} />
      <div
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void addImages([...e.dataTransfer.files]); } setOver(false); }}
        style={{ position: 'relative', maxWidth: 820, margin: '0 auto', borderRadius: 'var(--radius-lg)', background: 'var(--bg-input)', transition: 'box-shadow .12s',
          boxShadow: over ? 'var(--ring-focus), inset 0 0 0 1px var(--accent)' : focused ? 'var(--ring-focus), inset 0 0 0 1px var(--accent)' : 'inset 0 0 0 1px var(--border-strong)' }}>
        {slash !== null && commands.length ? (
          <div role="listbox" aria-label="Commands" style={{ position: 'absolute', left: 0, right: 0, bottom: 'calc(100% + 6px)', borderRadius: 'var(--radius-lg)', background: 'var(--bg-raised)', boxShadow: 'var(--shadow-popover, 0 8px 24px rgba(0,0,0,.4)), inset 0 0 0 1px var(--border-strong)', padding: 4, zIndex: 20, maxHeight: 260, overflow: 'auto' }}>
            {commands.map((c, i) => (
              <div key={c.name} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); pickCommand(c); }} onMouseEnter={() => setHi(i)}
                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: i === hi ? 'var(--bg-selected, var(--bg-hover))' : undefined }}>
                <i className={'ph ph-' + c.icon} style={{ fontSize: 13, color: c.kind === 'helm' ? 'var(--accent-text)' : 'var(--text-3)' }} />
                <span style={{ font: '500 12.5px/1.5 var(--font-mono)', color: 'var(--text-1)' }}>/{c.name}</span>
                {c.arg ? <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)' }}>{c.arg}</span> : null}
                <span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.desc}</span>
                <span style={{ font: '400 11px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>{c.kind === 'helm' ? 'helm' : agentName(app, s)}</span>
              </div>
            ))}
          </div>
        ) : null}
        {mention && entries.length ? (
          <div role="listbox" style={{ position: 'absolute', left: 0, right: 0, bottom: 'calc(100% + 6px)', borderRadius: 'var(--radius-lg)', background: 'var(--bg-raised)', boxShadow: 'var(--shadow-popover, 0 8px 24px rgba(0,0,0,.4)), inset 0 0 0 1px var(--border-strong)', padding: 4, zIndex: 20, maxHeight: 260, overflow: 'auto' }}>
            {entries.map(({ who, v: f }, i) => {
              const cut = f.lastIndexOf('/');
              if (who) return (
                <div key={'@' + f} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); pick(f); }} onMouseEnter={() => setHi(i)}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: i === hi ? 'var(--bg-selected, var(--bg-hover))' : undefined }}>
                  <i className="ph ph-at" style={{ fontSize: 13, color: 'var(--accent-text)' }} />
                  <span style={{ font: '500 12.5px/1.5 var(--font-mono)', color: 'var(--text-1)' }}>{f}</span>
                  <span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>{f === 'all' ? 'Everyone replies' : f === s.panel!.owner ? 'Owner: edits and runs commands' : 'Read-only'}</span>
                </div>
              );
              return (
                <div key={f} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); pick(f); }} onMouseEnter={() => setHi(i)}
                  style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '6px 8px', borderRadius: 'var(--radius-sm)', cursor: 'pointer', background: i === hi ? 'var(--bg-selected, var(--bg-hover))' : undefined, minWidth: 0 }}>
                  <i className="ph ph-file" style={{ fontSize: 13, color: 'var(--text-3)', alignSelf: 'center' }} />
                  <span style={{ font: '500 12.5px/1.5 var(--font-mono)', color: 'var(--text-1)', whiteSpace: 'nowrap' }}>{f.slice(cut + 1)}</span>
                  {cut >= 0 ? <span style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', direction: 'rtl', textAlign: 'left', minWidth: 0 }}>{f.slice(0, cut)}</span> : null}
                </div>
              );
            })}
          </div>
        ) : null}
        {replying ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 8px 0 12px' }}>
            <div style={{ flex: 1, minWidth: 0 }}><ReplyQuote re={replying} /></div>
            <IconButton icon="x" label="Stop replying to this message" size="sm" onClick={() => setUI({ replying: null })} />
          </div>
        ) : null}
        <AttachmentChips images={images} onRemove={(id) => setImages((c) => c.filter((x) => x.id !== id))} />
        <textarea ref={inputRef} value={text} placeholder={placeholder} rows={short ? 1 : 2}
          onChange={(e) => { setText(e.target.value); histPos.current = -1; track(e.target.value, e.target.selectionStart); }}
          onKeyUp={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') track(e.currentTarget.value, e.currentTarget.selectionStart); }}
          onClick={(e) => track(e.currentTarget.value, e.currentTarget.selectionStart)}
          onPaste={(e) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); void addImages(f); } }}
          onKeyDown={onKeyDown}
          style={{ display: 'block', width: '100%', boxSizing: 'border-box', resize: 'none', border: 'none', outline: 'none', boxShadow: 'none', background: 'transparent', color: 'var(--text-1)', font: '400 13px/1.5 var(--font-sans)', padding: short ? '6px 12px 0' : '10px 12px 4px', maxHeight: short ? 96 : 200 }} />
        <div className="helm-comp-bar" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 6px 6px 8px', flexWrap: 'wrap' }}>
          <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} multiple hidden onChange={(e) => { void addImages([...(e.target.files || [])]); e.target.value = ''; }} />
          <details className="helm-composer-tools" data-expanded={experience.advanced} open={experience.advanced || scheduleNow > 0 ? true : undefined}><summary>More options</summary><div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>          <IconButton icon="at" label="Mention a file" size="sm" onClick={() => { const el = inputRef.current; const c = el ? el.selectionStart : text.length; const pre = text.slice(0, c); const lead = pre && !/\s$/.test(pre) ? ' ' : ''; setText(pre + lead + '@' + text.slice(c)); requestAnimationFrame(() => { el?.focus(); const p = c + lead.length + 1; el?.setSelectionRange(p, p); track(el!.value, p); }); }} />
          <IconButton icon="paperclip" label="Attach an image" size="sm" onClick={() => picker.current?.click()} />
          <PromptPicker s={s} onInsert={(t) => { const el = inputRef.current; const c = el ? el.selectionStart : text.length; const pre = text.slice(0, c); const lead = pre && !/\s$/.test(pre) ? '\n' : ''; setText(pre + lead + t + text.slice(c)); requestAnimationFrame(() => { el?.focus(); const p = c + lead.length + t.length; el?.setSelectionRange(p, p); }); }} />
          <SchedulePrompt s={s} text={text} onScheduled={() => setText('')} trigger={scheduleNow} />
          {s.panel ? null : <IconButton icon="users-three" label="Bring in another agent to discuss this" size="sm" onClick={() => setUI({ addingAgent: s.id })} />}
</div></details>
          {narrow ? <details className="helm-run-settings"><summary>Run settings</summary><div className="helm-comp-sel" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: 8 }}><Select size="sm" style={{ flexShrink: 0 }} aria-label="Model" value={s.panel ? s.model : `${s.backend}/${s.model}`} onChange={(e: any) => guard(api.setSessionModel(s.id, e.target.value as ModelAlias))} options={s.panel ? modelOptions(app, s.backend) : modelChoices(app)} />{can(app, s, 'effort') ? <Select size="sm" style={{ flexShrink: 0 }} aria-label="Reasoning effort" value={s.effort || 'default'} onChange={(e: any) => guard(api.setSessionEffort(s.id, e.target.value === 'default' ? null : (e.target.value as Effort)))} options={EFFORTS} /> : null}<Select size="sm" style={{ flexShrink: 0 }} aria-label="Command permissions" value={s.permMode} onChange={(e: any) => guard(api.setSessionPermMode(s.id, e.target.value as PermMode))} options={[{ value: 'ask', label: 'Ask before commands' }, { value: 'edits', label: 'Allow edits' }, ...(can(app, s, 'planMode') ? [{ value: 'plan', label: 'Plan only' }] : []), { value: 'all', label: 'Allow everything' }]} /></div></details> : <div className="helm-comp-sel" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '0 4px' }}><Select size="sm" style={{ flexShrink: 0 }} aria-label="Model" value={s.panel ? s.model : `${s.backend}/${s.model}`} onChange={(e: any) => guard(api.setSessionModel(s.id, e.target.value as ModelAlias))} options={s.panel ? modelOptions(app, s.backend) : modelChoices(app)} />{can(app, s, 'effort') ? <Select size="sm" style={{ flexShrink: 0 }} aria-label="Reasoning effort" value={s.effort || 'default'} onChange={(e: any) => guard(api.setSessionEffort(s.id, e.target.value === 'default' ? null : (e.target.value as Effort)))} options={EFFORTS} /> : null}<Select size="sm" style={{ flexShrink: 0 }} aria-label="Command permissions" value={s.permMode} onChange={(e: any) => guard(api.setSessionPermMode(s.id, e.target.value as PermMode))} options={[{ value: 'ask', label: 'Ask before commands' }, { value: 'edits', label: 'Allow edits' }, ...(can(app, s, 'planMode') ? [{ value: 'plan', label: 'Plan only' }] : []), { value: 'all', label: 'Allow everything' }]} /></div>}
          <span style={{ flex: 1 }} />
          {s.ctx ? <span className="helm-comp-ctx" title={`Context window: ${fmtTokens(s.ctx)} of ${ctxLabel} tokens in use`} style={{ font: '400 12px/1.5 var(--font-mono)', color: ctxPct >= 75 ? 'var(--status-attention-text)' : 'var(--text-3)', whiteSpace: 'nowrap' }}>{ctxPct}% context</span> : null}
          {working ? <Button size="sm" variant="ghost" kbd={narrow ? undefined : interruptKey === 'esc' ? 'Esc' : interruptKey === 'double-esc' ? 'Esc Esc' : undefined} onClick={() => guard(api.interrupt(s.id))}>Interrupt</Button> : null}
          <Button size="sm" variant="primary" icon="paper-plane-right" kbd={narrow ? undefined : enterSends ? '↵' : MOD() + '↵'} disabled={!text.trim() && !images.length} onClick={send}>Send</Button>
        </div>
      </div>
    </div>
  );
}

function useMedia(query: string) {
  const [m, setM] = React.useState(() => window.matchMedia(query).matches);
  React.useEffect(() => {
    const mq = window.matchMedia(query);
    const h = () => setM(mq.matches);
    h();
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [query]);
  return m;
}

function UsagePanel({ s, expanded = false, onClose }: { s: S; expanded?: boolean; onClose?(): void }) {
  const app = useApp();
  const { fmt } = useMoney();
  const sub = billingOf(app, s.backend) === 'subscription';
  const [width, grip, resetWidth] = usePaneWidth('usage-panel', 300, 240, 560, -1);
  const limit = s.maxSubagents ?? app.settings.maxSubagentsSession;
  const running = runningSubagents(s);
  const n = (v: string, l: string) => <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span style={{ font: '500 15px/1.5 var(--font-mono)' }}>{v}</span><span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>{l}</span></div>;
  const files = Object.entries(s.filesTouched);
  return (
    <aside className={expanded ? "helm-usage-expanded" : "helm-usage-panel"} style={{ position: 'relative', width, flex: 'none', borderLeft: '1px solid var(--border)', overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 20, background: 'var(--bg-panel)' }}>
      {expanded ? <Button size="sm" variant="ghost" icon="x" onClick={onClose}>Close session usage</Button> : null}
      <Grip edge="left" onMouseDown={grip} onDoubleClick={resetWidth} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <span style={label}>Usage</span>
        <Meter label="Context window" detail={fmtTokens(s.ctx) + ' / ' + windowLabel(contextWindow(s))} value={s.ctx} max={contextWindow(s)} warnAt={0.75} />
        {sub ? null : <Meter label="Session budget" detail={fmt(s.cost) + ' / ' + fmt(s.budget, true)} value={s.cost} max={s.budget} warnAt={app.settings.warnAt / 100} />}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginTop: 4 }}>
          {n(fmtTokens(s.tokens.input), 'Input')}{n(fmtTokens(s.tokens.output), 'Output')}{n(fmtTokens(s.tokens.cacheRead), 'Cache read')}{sub ? n(String(s.subagents.length), 'Subagents') : n(fmt(s.cost), 'Cost so far')}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ ...label, flex: 1, whiteSpace: 'nowrap' }}>Subagents · {running} / {limit}</span>
          <Select size="sm" value={s.maxSubagents == null ? 'default' : String(s.maxSubagents)} onChange={(e: any) => guard(api.setSessionMaxSubagents(s.id, e.target.value === 'default' ? null : +e.target.value))}
            options={[{ value: 'default', label: 'Default (' + app.settings.maxSubagentsSession + ')' }, ...[0, 1, 2, 3, 4, 6, 8, 12].map((n) => ({ value: String(n), label: n === 0 ? 'Off' : 'Up to ' + n }))]} />
        </div>
        <SubagentTree s={s} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={label}>Files touched · {files.length}</span>
        {files.length === 0 ? <span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>No changes yet.</span> : null}
        {files.slice(0, 40).map(([p, v]) => (
          <div {...keyboardClick} key={p} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => go({ screen: 'session', id: s.id, tab: 'changes' })}>
            <span style={{ flex: 1, minWidth: 0, font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', direction: 'rtl', textAlign: 'left' }}>{p}</span>
            <DiffStat additions={v.add} deletions={v.del} blocks={false} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={label}>{s.free ? 'Folder' : 'Worktree'}</span>
        <span className="selectable" style={{ font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-2)', wordBreak: 'break-all' }}>{tilde(s.worktree, app.home)}</span>
        <span style={{ font: '400 12px/1.45 var(--font-sans)', color: 'var(--text-3)' }}>{s.free ? (s.free.managed ? 'A folder made for this agent, with git so changes and checkpoints work. It is deleted only if you delete the session and choose to.' : 'Your own folder. The agent works in it directly, and helm never deletes it.') : <>Isolated from your main checkout.{s.removeAfterMerge || (s.deleteBranchAfterMerge ?? false) ? ' Removed after the PR merges.' : ''}</>}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <Button size="sm" variant="ghost" icon={s.archivedAt ? 'arrow-counter-clockwise' : 'archive'} disabled={!s.archivedAt && (s.status === 'working' || s.status === 'attention')} onClick={() => guard(api.archiveSession(s.id, !s.archivedAt))}>{s.archivedAt ? 'Restore' : 'Archive'}</Button>
          <Button size="sm" variant="ghost" icon="trash" onClick={() => setUI({ deleting: s.id })}>Delete session…</Button>
        </div>
      </div>
    </aside>
  );
}

function SubagentView({ s, subId }: { s: S; subId: string }) {
  const a = s.subagents.find((x) => x.id === subId);
  const key = `${s.id}~${subId}`;
  const items = useTranscript(key);
  const scroller = React.useRef<HTMLDivElement>(null);
  const stick = React.useRef(true);
  const [width, grip, resetWidth] = usePaneWidth('usage-panel', 300, 240, 560, -1);
  React.useEffect(() => { void loadTranscript(key); }, [key]);
  // Claude Code writes a subagent's own messages to disk lazily, so ask for a fresh read while looking at one.
  const working = a?.status === 'working';
  React.useEffect(() => {
    void api.refreshSubagent(s.id, subId);
    if (!working) return;
    const t = setInterval(() => void api.refreshSubagent(s.id, subId), 4000);
    return () => clearInterval(t);
  }, [s.id, subId, working]);
  React.useEffect(() => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [items]);
  if (!a) return <div style={{ padding: 24, font: '400 13px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>This subagent is no longer in the session.</div>;
  const parent = a.parentId ? s.subagents.find((x) => x.id === a.parentId) : undefined;
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 'none', padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 10, borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Button size="sm" variant="ghost" icon="arrow-left" onClick={() => (parent ? go({ screen: 'session', id: s.id, tab: 'conversation', sub: parent.id }) : go({ screen: 'session', id: s.id, tab: 'conversation' }))}>{parent ? parent.description : s.id}</Button>
          <i className="ph ph-tree-structure" style={{ fontSize: 18, color: 'var(--accent-text)' }} />
          <span style={{ font: '600 16px/1.5 var(--font-sans)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.description}</span>
          <Badge mono>{a.agentType}</Badge>
          <Badge tone={subTone(a.status) as any} dot>{subLabel(a.status)}</Badge>
        </div>
        <div style={{ display: 'flex', gap: 10, font: '400 12px/1.5 var(--font-mono)', color: 'var(--text-3)' }}>
          <span>started {clock(a.startedAt)}</span><span>·</span><span>{a.status === 'working' ? elapsed(a.startedAt) : elapsed(a.startedAt, a.endedAt)}</span><span>·</span><span>{a.tools} tool calls</span><span>·</span><span>{fmtTokens(a.tokens)} tokens</span>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <TranscriptList items={items || []} renderItem={(m) => <TranscriptItem m={m} s={s} onDeny={() => undefined} />}
            header={!items ? <span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>Loading transcript…</span> : null}
            footer={<>
              {a.status === 'working' ? <div style={{ marginLeft: 44, marginRight: 12, display: 'flex', alignItems: 'center', gap: 8, font: '400 12px/1.5 var(--font-sans)', color: 'var(--status-working-text)' }}><i className="ph ph-circle-notch" style={{ fontSize: 14, animation: 'helm-spin .9s linear infinite' }} />Working</div> : null}
              <div style={{ marginLeft: 44, marginRight: 12, font: '400 12px/1.45 var(--font-sans)', color: 'var(--text-3)' }}>This transcript is read-only. Message the parent agent from the session's conversation.</div>
            </>} />
        </div>
        <aside className="helm-hide-phone" style={{ position: 'relative', width, flex: 'none', borderLeft: '1px solid var(--border)', overflow: 'auto', padding: 16, background: 'var(--bg-panel)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Grip edge="left" onMouseDown={grip} onDoubleClick={resetWidth} />
          <span style={label}>All subagents</span>
          <SubagentTree s={s} selected={subId} />
        </aside>
      </div>
    </div>
  );
}

export function Session({ id, tab, setTab, themeKey, sub, file, line, msg }: { id: string; tab: string; setTab(t: string): void; themeKey: 'dark' | 'light'; sub?: string; file?: string; line?: number; msg?: number }) {
  const app = useApp();
  const experience = useExperience();
  const [showUsage, setShowUsage] = React.useState(false);
  React.useEffect(() => {
    if (!showUsage) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); setShowUsage(false); } };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [showUsage]);
  const compact = useNarrow(1100);
  const s = app.sessions.find((x) => x.id === id);
  const items = useTranscript(id);
  const input = React.useRef<HTMLTextAreaElement>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  const stick = React.useRef(true);
  const interruptKey = app.settings.interruptKey;
  const lastEsc = React.useRef(0);

  React.useEffect(() => { void loadTranscript(id); }, [id]);
  React.useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [items, tab, s?.step]);

  React.useEffect(() => {
    if (!s) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && s.status === 'working' && !e.defaultPrevented && interruptKey !== 'off') {
        if (interruptKey === 'esc') void api.interrupt(s.id);
        else if (Date.now() - lastEsc.current < 1500) { lastEsc.current = 0; void api.interrupt(s.id); }
        else { lastEsc.current = Date.now(); toast({ tone: 'neutral', title: 'Press Esc again to interrupt' }); }
      }
      if (e.key === 'Enter' && mod(e) && s.ask?.type === 'approve' && !(e.target as HTMLTextAreaElement).value) { e.preventDefault(); void guard(api.resolveAsk(s.id, s.ask.id, { decision: 'approve' })); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s?.status, s?.ask?.id, s?.id, interruptKey]);

  if (!s) return <div style={{ padding: 24, font: '400 13px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>This session no longer exists.</div>;

  let body: React.ReactNode;
  if (sub) body = <SubagentView s={s} subId={sub} />;
  else if (s.remoteOwner && s.worktreeGone && (tab === 'code' || tab === 'changes')) body = <div style={{ ...gone, flex: 1 }}>The code is on {s.remoteOwner}. Take control of this session to bring it here.</div>;
  else if (s.worktreeGone && (tab === 'code' || tab === 'changes')) body = <div style={{ ...gone, flex: 1 }}>The worktree was removed after this was merged{s.mergedInto ? ` into ${s.mergedInto}` : ''}, so there is no code to browse here. The conversation is kept.</div>;
  else if (tab === 'code') body = <CodeView wsId={s.id} session={s} branch={s.branch} themeKey={themeKey} open={file ? { path: file, line } : undefined} />;
  else if (tab === 'changes') body = <Changes s={s} />;
  else body = (
    <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, minHeight: 0 }}>
          <TranscriptList items={items || []} focusIndex={msg} renderItem={(m, i) => <TranscriptItem m={m} s={s} index={i} onDeny={() => input.current?.focus()} />}
            header={!items ? <span style={{ font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>Loading conversation…</span> : null}
            footer={<>
              {s.status === 'working' ? (
                s.preparing ? (
                  <div style={{ marginLeft: 44, marginRight: 12, maxWidth: 360 }}>
                    <Meter tone="accent" label={s.step} value={s.preparing.done} max={s.preparing.total} detail={Math.round((s.preparing.done / s.preparing.total) * 100) + '%'} />
                  </div>
                ) : (
                <div style={{ marginLeft: 44, marginRight: 12, display: 'flex', alignItems: 'center', gap: 8, font: '400 12px/1.5 var(--font-sans)', color: 'var(--status-working-text)' }}>
                  <i className="ph ph-circle-notch" style={{ fontSize: 14, animation: 'helm-spin .9s linear infinite' }} />{s.step}
                </div>
                )
              ) : null}
              {s.status === 'idle' && s.step ? <div style={{ marginLeft: 44, marginRight: 12, font: '400 12px/1.5 var(--font-sans)', color: 'var(--text-3)' }}>{s.step}</div> : null}
            </>} />
        </div>
        {s.remoteOwner ? <div style={{ ...gone, padding: '0 20px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>This session belongs to {s.remoteOwner}, so this copy is read-only.<Button variant="primary" icon="hand-grabbing" onClick={() => guard(api.takeControl(s.id))}>Take control</Button></div> : s.worktreeGone ? <div style={{ ...gone, padding: '0 20px 16px' }}>Merged{s.mergedInto ? ` into ${s.mergedInto}` : ''} and archived. The worktree was removed, so this session cannot be continued.</div> : <Composer s={s} inputRef={input} />}
      </div>
      {(experience.detailedUsage && !compact) || showUsage ? <UsagePanel s={s} expanded={showUsage} onClose={() => setShowUsage(false)} /> : null}
    </div>
  );
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <SessionHeader s={s} tab={tab} setTab={setTab} />
      {!experience.advanced || compact ? <button className="helm-usage-toggle" onClick={() => setShowUsage(!showUsage)} aria-expanded={showUsage}>{showUsage ? 'Hide' : 'Show'} session usage</button> : null}
      {body}
    </div>
  );
}

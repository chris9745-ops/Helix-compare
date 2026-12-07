import { useState, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getConnections, getGapSections, collectGapSection, compareGap, downloadGapReport, saveBlob } from '../lib/api';
import PageHeader from '../components/PageHeader';
import Button from '../components/Button';
import { GAP_PRESETS } from '../lib/presets';
import styles from './GapReportPage.module.css';

// Everything one customer has in a source environment that the target doesn't (and what differs):
// foundation, people, support groups, SLM, custom fields, workflow, forms and views, custom data,
// Innovation Studio bundles, DWP and CMDB. Collected section by section from both environments.

const STORAGE_KEY = 'helix.gapProfile';
const DEFAULT_SHARED = 'WOI:WorkOrder\nHPD:Help Desk\nWOI:WorkOrderInterface_Create\nHPD:IncidentInterface_Create\nAST:BaseElement\nCTR:ContractBase\nCTM:People\nSRM:Request\nNN:RequestBridge_Interface';
const EMPTY = { company: '', nameTokens: '', customFormPrefixes: '', bundlePrefixes: '', sharedForms: DEFAULT_SHARED, leaveOut: 'Test IT\n\\bUAT\\b\nPOC\nBackfill\nOneTime\nPITDemo' };

function loadProfile() {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') }; } catch { return EMPTY; }
}
function rememberProfile(p) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
}

const errText = (e) => e?.response?.data?.error || e?.message || String(e);
const secs = (ms) => (ms === undefined ? '' : `${(ms / 1000).toFixed(1)}s`);
const brief = (v) => (v ? Object.entries(v).filter(([, x]) => x !== '' && x != null).map(([k, x]) => `${k}: ${x}`).join(' · ') : '');

function ConnectionPicker({ label, value, onChange, connections }) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <select className={styles.select} value={value || ''} onChange={e => onChange(e.target.value || null)}>
        <option value="">— select instance —</option>
        {connections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
  );
}

function TextField({ label, hint, value, onChange, multiline, placeholder }) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      {multiline
        ? <textarea className={styles.textarea} rows={4} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
        : <input className={styles.input} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />}
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}

function Progress({ sections, status, leftName, rightName }) {
  return (
    <table className={styles.progress}>
      <thead><tr><th>Section</th><th>{leftName}</th><th>{rightName}</th></tr></thead>
      <tbody>
        {sections.map(s => (
          <tr key={s.id}>
            <td>{s.title}</td>
            {['left', 'right'].map(side => {
              const st = status[`${side}:${s.id}`];
              return (
                <td key={side} className={st?.state === 'error' ? styles.bad : st?.state === 'done' ? styles.good : styles.muted}>
                  {!st ? 'waiting' : st.state === 'running' ? 'reading…' : st.state === 'error' ? `error: ${st.error}` : `done ${secs(st.ms)}${st.setErrors ? ` · ${st.setErrors} set error(s)` : ''}`}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RecordRows({ title, rows, kind, cls }) {
  if (!rows.length) return null;
  return (
    <>
      <tr className={styles.groupRow}><td colSpan={3}>{title} ({rows.length})</td></tr>
      {rows.map(r => (
        <tr key={`${kind}-${r.key}`} className={cls}>
          <td className={styles.keyCell}>{r.key}</td>
          <td colSpan={2} className={styles.detailCell}>
            {kind === 'different'
              ? r.changes.map(c => <div key={c.field}><span className={styles.fieldName}>{c.field}</span> <span className={styles.leftVal}>{c.left || '(blank)'}</span> → <span className={styles.rightVal}>{c.right || '(blank)'}</span></div>)
              : brief(r.v)}
          </td>
        </tr>
      ))}
    </>
  );
}

function SetResult({ set, leftName, rightName, showLeftOut }) {
  const [open, setOpen] = useState(false);
  const gaps = set.mode === 'counts' ? set.summary.differ : set.summary.missing + set.summary.different + set.summary.rightOnly;
  return (
    <div className={styles.set}>
      <button type="button" className={styles.setHead} onClick={() => setOpen(o => !o)}>
        <span className={styles.caret}>{open ? '▾' : '▸'}</span>
        <span className={styles.setTitle}>{set.title}</span>
        {set.mode === 'counts'
          ? <span className={gaps ? styles.badgeAmber : styles.badgeGreen}>{gaps} of {set.summary.rows} counts differ</span>
          : <>
              <span className={styles.badgeNeutral}>{leftName} {set.summary.left} · {rightName} {set.summary.right}</span>
              {set.summary.missing > 0 && <span className={styles.badgeRed}>{set.summary.missing} missing</span>}
              {set.summary.different > 0 && <span className={styles.badgeAmber}>{set.summary.different} different</span>}
              {set.summary.rightOnly > 0 && <span className={styles.badgeBlue}>{set.summary.rightOnly} only in {rightName}</span>}
              {set.summary.leftOut > 0 && <span className={styles.badgeNeutral}>{set.summary.leftOut} left out</span>}
              {!gaps && !set.errors.length && <span className={styles.badgeGreen}>no gaps</span>}
            </>}
        {set.errors.length > 0 && <span className={styles.badgeRed}>read error</span>}
      </button>
      {open && (
        <div className={styles.setBody}>
          {set.errors.map(e => <div key={e} className={styles.errorLine}>Could not read: {e}</div>)}
          {set.notes.map(n => <div key={n} className={styles.note}>{n}</div>)}
          {set.mode === 'counts' ? (
            <table className={styles.table}>
              <thead><tr><th>Count</th><th>{leftName}</th><th>{rightName}</th></tr></thead>
              <tbody>
                {set.rows.map(r => (
                  <tr key={r.label} className={r.differs ? styles.trAmber : ''}>
                    <td className={styles.keyCell}>{r.label}</td><td>{String(r.left)}</td><td>{String(r.right)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className={styles.table}>
              <tbody>
                <RecordRows title={`Missing in ${rightName}`} rows={set.missing} kind="missing" cls={styles.trRed} />
                <RecordRows title="Different" rows={set.different} kind="different" cls={styles.trAmber} />
                <RecordRows title={`Only in ${rightName}`} rows={set.rightOnly} kind="rightOnly" cls={styles.trBlue} />
                {showLeftOut && <RecordRows title="Left out (expected)" rows={set.leftOut} kind="leftOut" cls={styles.trMuted} />}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export default function GapReportPage() {
  const { data: connections = [] } = useQuery({ queryKey: ['connections'], queryFn: getConnections });
  const { data: sections = [] } = useQuery({ queryKey: ['gapSections'], queryFn: getGapSections });

  const [leftId, setLeftId] = useState(null);
  const [rightId, setRightId] = useState(null);
  const [profile, setProfile] = useState(loadProfile);
  const [advanced, setAdvanced] = useState(false);
  const [skip, setSkip] = useState({});
  const [status, setStatus] = useState({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [snapshots, setSnapshots] = useState(null);
  const [report, setReport] = useState(null);
  const [showLeftOut, setShowLeftOut] = useState(false);
  const [onlyGaps, setOnlyGaps] = useState(true);
  const fileRef = useRef(null);

  const leftConn = connections.find(c => c.id === leftId);
  const rightConn = connections.find(c => c.id === rightId);
  const leftName = report?.left.name || leftConn?.name || 'Source';
  const rightName = report?.right.name || rightConn?.name || 'Target';
  const chosen = sections.filter(s => !skip[s.id]);
  const set = (k) => (v) => setProfile(p => ({ ...p, [k]: v }));

  async function run() {
    setError(null); setReport(null); setSnapshots(null); setStatus({}); setRunning(true);
    rememberProfile(profile);
    const takenAt = new Date().toISOString();
    const left = { name: leftConn.name, takenAt, profile, sections: {} };
    const right = { name: rightConn.name, takenAt, profile, sections: {} };
    try {
      for (const s of chosen) {
        await Promise.all([[left, leftId, 'left'], [right, rightId, 'right']].map(async ([snap, connId, side]) => {
          const key = `${side}:${s.id}`;
          setStatus(st => ({ ...st, [key]: { state: 'running' } }));
          try {
            const r = await collectGapSection({ connId, section: s.id, profile });
            snap.sections[s.id] = r.section;
            const setErrors = (r.section.sets || []).filter(x => x.error).length;
            setStatus(st => ({ ...st, [key]: { state: 'done', ms: r.section.ms, setErrors } }));
          } catch (e) {
            setStatus(st => ({ ...st, [key]: { state: 'error', error: errText(e) } }));
            snap.sections[s.id] = { id: s.id, title: s.title, sets: [{ id: 'all', title: s.title, mode: 'records', items: {}, error: errText(e) }] };
          }
        }));
      }
      setSnapshots({ left, right });
      setReport(await compareGap({ left, right, profile }));
    } catch (e) {
      setError(errText(e));
    } finally {
      setRunning(false);
    }
  }

  async function loadSnapshots(files) {
    setError(null);
    try {
      const parsed = await Promise.all([...files].map(async f => JSON.parse(await f.text())));
      const pair = parsed.length === 1 && parsed[0].left && parsed[0].right ? parsed[0] : { left: parsed[0], right: parsed[1] };
      if (!pair.left?.sections || !pair.right?.sections) throw new Error('Pick one saved snapshot pair, or two single snapshots (source first, then target).');
      const p = { ...EMPTY, ...(pair.left.profile || profile) };
      for (const k of ['nameTokens', 'customFormPrefixes', 'bundlePrefixes', 'sharedForms', 'leaveOut']) if (Array.isArray(p[k])) p[k] = p[k].join(k === 'nameTokens' || k.endsWith('Prefixes') ? ', ' : '\n');
      setProfile(p);
      setSnapshots(pair);
      setReport(await compareGap({ left: pair.left, right: pair.right, profile: p }));
    } catch (e) {
      setError(errText(e));
    }
  }

  const visibleSections = useMemo(() => {
    if (!report) return [];
    if (!onlyGaps) return report.sections;
    return report.sections.map(s => ({
      ...s,
      sets: s.sets.filter(x => x.errors.length || (x.mode === 'counts' ? x.summary.differ : x.summary.missing + x.summary.different + x.summary.rightOnly))
    })).filter(s => s.sets.length);
  }, [report, onlyGaps]);

  const canRun = leftId && rightId && leftId !== rightId && profile.company.trim() && chosen.length && !running;

  return (
    <div className={styles.page}>
      <PageHeader
        title="Environment gap report"
        subtitle="What one customer has in the source environment that the target doesn't: foundation, people, SLM, workflow, fields, DWP, Innovation Studio and CMDB."
        actions={report && (
          <>
            <Button size="sm" onClick={() => downloadGapReport(report, 'md').catch(e => setError(errText(e)))}>Markdown</Button>
            <Button size="sm" onClick={() => downloadGapReport(report, 'csv').catch(e => setError(errText(e)))}>CSV</Button>
            {snapshots && <Button size="sm" variant="ghost" onClick={() => saveBlob(new Blob([JSON.stringify(snapshots)], { type: 'application/json' }), `gap-snapshots-${profile.company.replace(/[^A-Za-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.json`)}>Save snapshots</Button>}
          </>
        )}
      />

      <div className={styles.body}>
        <div className={styles.controls}>
          <div className={styles.row}>
            <ConnectionPicker label="Source (e.g. Dev)" value={leftId} onChange={setLeftId} connections={connections} />
            <span className={styles.vs}>vs</span>
            <ConnectionPicker label="Target (e.g. Prod)" value={rightId} onChange={setRightId} connections={connections} />
            <label className={styles.field}>
              <span className={styles.label}>Preset</span>
              <select className={styles.select} value="" onChange={e => { const p = GAP_PRESETS.find(x => x.label === e.target.value); if (p) setProfile(cur => ({ ...cur, ...p })); }}>
                <option value="">— apply a preset —</option>
                {GAP_PRESETS.map(p => <option key={p.label}>{p.label}</option>)}
              </select>
            </label>
          </div>
          <div className={styles.row}>
            <TextField label="Company" value={profile.company} onChange={set('company')} placeholder="The Rockefeller University" hint="Exactly as on COM:Company" />
            <TextField label="Name tokens" value={profile.nameTokens} onChange={set('nameTokens')} placeholder="RF, Rock, CGB" hint="Workflow, menus, guides and services with these in the name. Up to 3 letters: whole token, exact case." />
            <TextField label="Custom form prefixes" value={profile.customFormPrefixes} onChange={set('customFormPrefixes')} placeholder="NN:CGB" hint="Their records are counted, and workflow on them is included" />
            <TextField label="Innovation Studio bundles" value={profile.bundlePrefixes} onChange={set('bundlePrefixes')} placeholder="com.rock." />
          </div>
          <button type="button" className={styles.linkBtn} onClick={() => setAdvanced(a => !a)}>{advanced ? '▾' : '▸'} Sections, shared forms and leave-out rules</button>
          {advanced && (
            <div className={styles.row}>
              <div className={styles.field}>
                <span className={styles.label}>Sections</span>
                <div className={styles.checks}>
                  {sections.map(s => (
                    <label key={s.id} className={styles.check}>
                      <input type="checkbox" checked={!skip[s.id]} onChange={e => setSkip(k => ({ ...k, [s.id]: !e.target.checked }))} /> {s.title}
                    </label>
                  ))}
                </div>
              </div>
              <TextField multiline label="Shared forms (custom fields)" value={profile.sharedForms} onChange={set('sharedForms')} hint="One per line" />
              <TextField multiline label="Leave out (regex, one per line)" value={profile.leaveOut} onChange={set('leaveOut')} hint="Matches are listed as expected, not as gaps" />
            </div>
          )}
          <div className={styles.row}>
            <Button variant="primary" loading={running} disabled={!canRun} onClick={run}>Run gap report</Button>
            <Button variant="ghost" disabled={running} onClick={() => fileRef.current?.click()}>Compare saved snapshots…</Button>
            <input ref={fileRef} type="file" accept="application/json" multiple hidden onChange={e => { loadSnapshots(e.target.files); e.target.value = ''; }} />
            {leftId && leftId === rightId && <span className={styles.warn}>Pick two different instances.</span>}
            <span className={styles.hint}>Read-only. Uses each connection's own login, so results show what that account can see. Workflow comes from the AR System Metadata forms, which usually need an admin account.</span>
          </div>
          {error && <div className={styles.errorLine}>{error}</div>}
        </div>

        {(running || (Object.keys(status).length > 0 && !report)) && (
          <Progress sections={chosen} status={status} leftName={leftConn?.name || 'Source'} rightName={rightConn?.name || 'Target'} />
        )}

        {report && (
          <div className={styles.results}>
            <div className={styles.totals}>
              <span className={styles.badgeRed}>{report.totals.missing} missing in {rightName}</span>
              <span className={styles.badgeAmber}>{report.totals.different} different</span>
              <span className={styles.badgeBlue}>{report.totals.rightOnly} only in {rightName}</span>
              <span className={styles.badgeAmber}>{report.totals.countRowsDiffer} counts differ</span>
              <span className={styles.badgeNeutral}>{report.totals.leftOut} left out</span>
              {report.totals.errors > 0 && <span className={styles.badgeRed}>{report.totals.errors} read errors</span>}
              <label className={styles.check}><input type="checkbox" checked={onlyGaps} onChange={e => setOnlyGaps(e.target.checked)} /> Only sets with gaps</label>
              <label className={styles.check}><input type="checkbox" checked={showLeftOut} onChange={e => setShowLeftOut(e.target.checked)} /> Show left-out items</label>
            </div>
            {visibleSections.length === 0 && <div className={styles.note}>No gaps found.</div>}
            {visibleSections.map(s => (
              <section key={s.id} className={styles.section}>
                <h2 className={styles.sectionTitle}>{s.title}</h2>
                {s.sets.map(x => <SetResult key={x.id} set={x} leftName={leftName} rightName={rightName} showLeftOut={showLeftOut} />)}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

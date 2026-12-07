/**
 * Markdown and CSV renderings of a gap report (see compare.js). Pure functions, no I/O.
 */
const { csv, cell, slug, day } = require('../reports');

const STATUS = { missing: 'Missing in target', different: 'Different', rightOnly: 'Only in target', leftOut: 'Left out (expected)' };

const brief = (v) => (v ? Object.entries(v).filter(([, x]) => x !== '' && x !== undefined).map(([k, x]) => `${k}: ${x}`).join('; ') : '');
const changeText = (changes) => changes.map(c => `${c.field}: ${c.left || '(blank)'} → ${c.right || '(blank)'}`).join('; ');

function gapMarkdown(report, { maxRows = 400 } = {}) {
  const L = report.left.name, R = report.right.name;
  const out = [];
  out.push(`# Environment gap report: ${report.profile.company}`, '');
  out.push(`- **Source:** ${L} (taken ${report.left.takenAt || 'n/a'})`);
  out.push(`- **Target:** ${R} (taken ${report.right.takenAt || 'n/a'})`);
  out.push(`- **Generated:** ${report.generatedAt}`);
  out.push(`- **Name tokens:** ${report.profile.nameTokens.join(', ') || '(none)'} · **Custom forms:** ${report.profile.customFormPrefixes.join(', ') || '(none)'} · **Bundles:** ${report.profile.bundlePrefixes.join(', ') || '(none)'}`, '');
  const t = report.totals;
  out.push(`**Totals:** ${t.missing} missing in ${R} · ${t.different} different · ${t.rightOnly} only in ${R} · ${t.countRowsDiffer} count rows differ · ${t.leftOut} left out as expected${t.errors ? ` · ${t.errors} read errors` : ''}`, '');

  out.push('## Summary', '', `| Section | Set | ${L} | ${R} | Missing | Different | Only in ${R} |`, '| --- | --- | --- | --- | --- | --- | --- |');
  for (const s of report.sections) for (const set of s.sets) {
    if (set.mode === 'counts') out.push(`| ${cell(s.title)} | ${cell(set.title)} | | | | ${set.summary.differ} of ${set.summary.rows} counts | |`);
    else out.push(`| ${cell(s.title)} | ${cell(set.title)} | ${set.summary.left} | ${set.summary.right} | ${set.summary.missing} | ${set.summary.different} | ${set.summary.rightOnly} |`);
  }
  out.push('');

  for (const s of report.sections) {
    out.push(`## ${s.title}`, '');
    for (const set of s.sets) {
      out.push(`### ${set.title}`, '');
      for (const e of set.errors) out.push(`> Could not read: ${e}`);
      for (const n of set.notes) out.push(`> ${n}`);
      if (set.errors.length || set.notes.length) out.push('');
      if (set.mode === 'counts') {
        out.push(`| Count | ${L} | ${R} | |`, '| --- | --- | --- | --- |');
        for (const r of set.rows) out.push(`| ${cell(r.label)} | ${cell(r.left)} | ${cell(r.right)} | ${r.differs ? '**differs**' : ''} |`);
        out.push('');
        continue;
      }
      let any = false;
      for (const k of ['missing', 'different', 'rightOnly']) {
        const rows = set[k];
        if (!rows.length) continue;
        any = true;
        out.push(`**${STATUS[k]} (${rows.length})**`, '', '| Name | Detail |', '| --- | --- |');
        for (const r of rows.slice(0, maxRows)) out.push(`| ${cell(r.key)} | ${cell(k === 'different' ? changeText(r.changes) : brief(r.v))} |`);
        if (rows.length > maxRows) out.push(`| … ${rows.length - maxRows} more (see the CSV) | |`);
        out.push('');
      }
      if (set.leftOut.length) out.push(`_${set.leftOut.length} left out as expected (Test IT / UAT / POC and similar)._`, '');
      if (!any && !set.errors.length) out.push('_No gaps._', '');
    }
  }
  return out.join('\n');
}

function gapCsv(report) {
  const rows = [['Section', 'Set', 'Status', 'Name', 'Detail', report.left.name, report.right.name]];
  for (const s of report.sections) for (const set of s.sets) {
    for (const e of set.errors) rows.push([s.title, set.title, 'Read error', '', e, '', '']);
    if (set.mode === 'counts') {
      for (const r of set.rows) rows.push([s.title, set.title, r.differs ? 'Count differs' : 'Count same', r.label, '', r.left, r.right]);
      continue;
    }
    for (const k of ['missing', 'different', 'rightOnly', 'leftOut']) {
      for (const r of set[k]) rows.push([s.title, set.title, STATUS[k], r.key, k === 'different' ? changeText(r.changes) : brief(r.v), k === 'rightOnly' ? '' : 'yes', k === 'missing' ? '' : 'yes']);
    }
  }
  return csv(rows);
}

const reportFileName = (report, ext) => `gap-${slug(report.profile.company)}-${slug(report.left.name)}-vs-${slug(report.right.name)}-${day(new Date(report.generatedAt))}.${ext}`;

module.exports = { gapMarkdown, gapCsv, reportFileName };

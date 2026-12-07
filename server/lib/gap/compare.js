/**
 * Compare two snapshots (left = source, usually Dev; right = target, usually Prod).
 *
 * A snapshot is { sections: { [id]: section } } as produced by collectSection. For each set:
 *   records → missing (left only), different (both, hash differs), rightOnly, leftOut
 *   counts  → one row per label with both numbers; rows that differ are flagged
 *
 * Items whose key matches a leave-out pattern are listed under leftOut instead of missing/rightOnly,
 * so Test IT / UAT / POC objects don't drown the real gaps.
 */
const { leaveOutMatcher } = require('./profile');

function fieldChanges(l = {}, r = {}, ignore = []) {
  const keys = [...new Set([...Object.keys(l), ...Object.keys(r)])].filter(k => !ignore.includes(k)).sort();
  return keys.filter(k => (l[k] ?? '') !== (r[k] ?? '')).map(k => ({ field: k, left: l[k] ?? '', right: r[k] ?? '' }));
}

function compareRecords(ls = {}, rs = {}, isLeftOut) {
  const L = ls.items || {}, R = rs.items || {};
  const missing = [], different = [], rightOnly = [], leftOut = [];
  let same = 0;
  for (const [key, item] of Object.entries(L)) {
    const other = R[key];
    if (!other) { (isLeftOut(key) ? leftOut : missing).push({ key, side: 'left', v: item.v }); continue; }
    if ((item.h || '') !== (other.h || '')) {
      const changes = fieldChanges(item.v, other.v, item.ignore || []);
      different.push({ key, changes: changes.length ? changes : [{ field: '(definition)', left: 'differs', right: 'differs' }] });
    } else same++;
  }
  for (const [key, item] of Object.entries(R)) {
    if (!L[key]) (isLeftOut(key) ? leftOut : rightOnly).push({ key, side: 'right', v: item.v });
  }
  const byKey = (a, b) => a.key.localeCompare(b.key);
  return {
    summary: { left: Object.keys(L).length, right: Object.keys(R).length, same, missing: missing.length, different: different.length, rightOnly: rightOnly.length, leftOut: leftOut.length },
    missing: missing.sort(byKey), different: different.sort(byKey), rightOnly: rightOnly.sort(byKey), leftOut: leftOut.sort(byKey)
  };
}

function compareCounts(ls = {}, rs = {}) {
  const L = ls.counts || {}, R = rs.counts || {};
  const rows = [...new Set([...Object.keys(L), ...Object.keys(R)])].sort().map(label => ({
    label, left: L[label] ?? 0, right: R[label] ?? 0, differs: String(L[label] ?? 0) !== String(R[label] ?? 0)
  }));
  return { summary: { rows: rows.length, differ: rows.filter(r => r.differs).length }, rows };
}

function compareSnapshots(left, right, profile) {
  const isLeftOut = leaveOutMatcher(profile.leaveOut || []);
  const ids = [...new Set([...Object.keys(left.sections || {}), ...Object.keys(right.sections || {})])];
  const sections = ids.map(id => {
    const ls = left.sections?.[id] || { sets: [] };
    const rs = right.sections?.[id] || { sets: [] };
    const setIds = [...new Set([...(ls.sets || []).map(s => s.id), ...(rs.sets || []).map(s => s.id)])];
    const sets = setIds.map(setId => {
      const a = (ls.sets || []).find(s => s.id === setId) || {};
      const b = (rs.sets || []).find(s => s.id === setId) || {};
      const mode = a.mode || b.mode || 'records';
      const base = { id: setId, title: a.title || b.title || setId, mode, errors: [a.error && `${left.name}: ${a.error}`, b.error && `${right.name}: ${b.error}`].filter(Boolean), notes: [...new Set([a.note, b.note].filter(Boolean))] };
      return { ...base, ...(mode === 'counts' ? compareCounts(a, b) : compareRecords(a, b, isLeftOut)) };
    });
    return { id, title: ls.title || rs.title || id, sets };
  });

  const totals = { missing: 0, different: 0, rightOnly: 0, leftOut: 0, countRowsDiffer: 0, errors: 0 };
  for (const s of sections) for (const set of s.sets) {
    totals.errors += set.errors.length;
    if (set.mode === 'counts') totals.countRowsDiffer += set.summary.differ;
    else for (const k of ['missing', 'different', 'rightOnly', 'leftOut']) totals[k] += set.summary[k];
  }
  return {
    generatedAt: new Date().toISOString(),
    left: { name: left.name, takenAt: left.takenAt },
    right: { name: right.name, takenAt: right.takenAt },
    profile,
    totals,
    sections
  };
}

module.exports = { compareSnapshots, compareRecords, compareCounts, fieldChanges };

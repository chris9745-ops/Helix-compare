/**
 * Environment gap report — everything for one customer, source vs target (e.g. Dev vs Prod).
 *
 *   GET  /api/gap/sections                       the sections, in the order the UI collects them
 *   POST /api/gap/collect   { connId, section, profile }   one section from one connection
 *   POST /api/gap/compare   { left, right, profile }       two snapshots -> report
 *   POST /api/gap/report    { report, format: md|csv }     a download of a report
 *
 * The client collects section by section (short requests, live progress, fits serverless time
 * limits), keeps the two snapshots, and asks for the comparison. Snapshots can be saved as JSON
 * and compared again later, which is also how history works for now.
 */
const express = require('express');
const router = express.Router();
const store = require('../lib/connectionStore');
const { createFetcher } = require('../lib/gap/fetcher');
const { SECTIONS, collectSection } = require('../lib/gap/collectors');
const { normalizeProfile } = require('../lib/gap/profile');
const { compareSnapshots } = require('../lib/gap/compare');
const { gapMarkdown, gapCsv, reportFileName } = require('../lib/gap/report');

router.get('/sections', (req, res) => res.json({ sections: SECTIONS }));

router.post('/collect', async (req, res) => {
  const { connId, section } = req.body || {};
  if (!connId) return res.status(400).json({ error: 'connId is required' });
  if (!section) return res.status(400).json({ error: 'section is required' });
  const profile = normalizeProfile(req.body.profile);
  const conn = await store.getById(req.user.uid, connId);
  if (!conn) return res.status(404).json({ error: 'Connection not found' });
  try {
    const data = await collectSection(createFetcher(conn), profile, section);
    res.json({ connection: { id: conn.id, name: conn.name }, section: data });
  } catch (err) {
    err.helixContext = err.helixContext || `connection "${conn.name}"`;
    throw err;
  }
});

function checkSnapshot(s, label) {
  if (!s || typeof s !== 'object' || typeof s.sections !== 'object') {
    const err = new Error(`${label} snapshot is missing or has no sections`);
    err.status = 400;
    throw err;
  }
}

router.post('/compare', (req, res) => {
  const { left, right } = req.body || {};
  checkSnapshot(left, 'Left');
  checkSnapshot(right, 'Right');
  const profile = normalizeProfile(req.body.profile || left.profile);
  res.json(compareSnapshots(left, right, profile));
});

router.post('/report', (req, res) => {
  const { report, format = 'md' } = req.body || {};
  if (!report || !Array.isArray(report.sections)) return res.status(400).json({ error: 'report is required' });
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${reportFileName(report, 'csv')}"`);
    return res.send(gapCsv(report));
  }
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${reportFileName(report, 'md')}"`);
  res.send(gapMarkdown(report));
});

module.exports = router;

/*
 * Run on the logged-in Labsmart Test database page in the browser console.
 * Read-only: follows catalog links with same-origin GET requests and saves JSON.
 * Stop early with LabsmartCatalogExport.stop(); save partial data with .save().
 */
(async function () {
  'use strict';
  const match = location.pathname.match(/^\/(\d+)\/lab_tests\/?$/);
  if (location.origin !== 'https://app.labsmartlis.com' || !match) {
    throw new Error('Open the Labsmart Test database page before running this script.');
  }
  if (window.LabsmartCatalogExport && window.LabsmartCatalogExport.running) {
    throw new Error('An export is already running.');
  }
  const account = match[1];
  const prefix = '/' + account + '/';
  const result = { schema: 'labsmart-catalog-export-v1', startedAt: new Date().toISOString(), source: location.origin, account, tests: [], panels: [], packages: [], errors: [], warnings: [] };
  const state = window.LabsmartCatalogExport = {
    running: true, stopped: false, result,
    stop() { this.stopped = true; console.log('Stopping after the current request.'); },
    save() {
      result.savedAt = new Date().toISOString();
      result.complete = !this.running && !this.stopped && result.errors.length === 0;
      const blob = new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url;
      a.download = 'labsmart-catalog-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  };
  const clean = el => el ? (el.innerText || el.textContent || '').trim() : '';
  const cells = row => Array.from(row.cells || []).map(clean);
  const val = el => el ? el.value : null;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  function safeUrl(path, pattern) {
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin || !pattern.test(url.pathname) || url.search || url.hash) throw new Error('Unexpected catalog URL: ' + url.pathname);
    return url;
  }
  const testPath = new RegExp('^/' + account + '/lab_tests/\\d+$');
  const fieldPath = new RegExp('^/' + account + '/lab_test_fields/\\d+/edit_reference_range$');
  const panelPath = new RegExp('^/' + account + '/lab_test_panels/\\d+$');
  const listPath = new RegExp('^/' + account + '/(?:lab_test_panels|test_packages)$');
  async function read(path, pattern) {
    const url = safeUrl(path, pattern);
    await sleep(200);
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      let response;
      try { response = await fetch(url.href, {method: 'GET', credentials: 'same-origin', headers: {'Accept': 'text/html', 'X-Requested-With': 'XMLHttpRequest'}, signal: controller.signal}); }
      finally { clearTimeout(timer); }
      if ((response.status === 429 || response.status >= 500) && attempt < 2) { await sleep(2000 * (attempt + 1)); continue; }
      if (!response.ok) throw new Error('HTTP ' + response.status + ' at ' + url.pathname);
      const finalUrl = new URL(response.url);
      if (finalUrl.origin !== location.origin || finalUrl.pathname !== url.pathname) throw new Error('Unexpected redirect; session may have expired: ' + url.pathname);
      const html = await response.text();
      if (!html.trim()) throw new Error('Empty response: ' + url.pathname);
      return new DOMParser().parseFromString(html, 'text/html');
    }
  }
  function parseRanges(doc) {
    const form = doc.querySelector('form[id^="edit_lab_test_field"]');
    if (!form) throw new Error('Reference editor form was not found');
    const type = doc.querySelector('select option[value="numeric_range"]')?.parentElement;
    const rows = Array.from(doc.querySelectorAll('#reference_ranges .nested-fields')).filter(row => row.querySelector('select[name$="[gender]"]'));
    const ranges = rows.map(row => {
      const ages = Array.from(row.querySelectorAll('[data-target="age-calculator.ageInput"]'));
      const units = Array.from(row.querySelectorAll('[data-target="age-calculator.ageMetric"]'));
      return {
        sex: val(row.querySelector('select[name$="[gender]"]')),
        minimumAge: val(ages[0]), minimumAgeUnit: val(units[0]),
        maximumAge: val(ages[1]), maximumAgeUnit: val(units[1]),
        lower: val(row.querySelector('[data-target="normal-value-display.lowerValue"]')),
        upper: val(row.querySelector('[data-target="normal-value-display.upperValue"]')),
        display: clean(row.querySelector('[data-target="normal-value-display.inWordsDisplay"]')),
        displayOverride: val(row.querySelector('[data-target="normal-value-display.inWordsInput"]'))
      };
    });
    if (val(type) === 'numeric_range' && !ranges.length) throw new Error('Numeric editor has no parsable range rows');
    return {type: val(type), text: val(doc.querySelector('textarea[name="lab_test_field[normal_value]"], input[name="lab_test_field[normal_value]"]')), ranges};
  }
  const seen = new Set();
  for (const row of document.querySelectorAll('tr')) {
    const a = Array.from(row.querySelectorAll('a[href]')).find(link => testPath.test(new URL(link.href, location.origin).pathname));
    if (!a) continue;
    const url = safeUrl(a.href, testPath);
    if (seen.has(url.pathname)) continue;
    seen.add(url.pathname);
    result.tests.push({id: url.pathname.split('/').pop(), sourcePath: url.pathname, catalogCells: cells(row), parameters: []});
  }
  if (!result.tests.length) { state.running = false; throw new Error('No tests found on this page; export stopped.'); }
  try {
    console.log('Found ' + result.tests.length + ' tests. Exporting read-only; keep this tab open.');
    for (const [index, test] of result.tests.entries()) {
      if (state.stopped) break;
      console.log('Test ' + (index + 1) + '/' + result.tests.length + ': ' + (test.catalogCells[1] || test.id));
      try {
        const doc = await read(test.sourcePath, testPath);
        const buttons = Array.from(doc.querySelectorAll('[data-popup-title^="Normal value - "][data-url]'));
        test.detailTables = Array.from(doc.querySelectorAll('table')).map(table => Array.from(table.querySelectorAll('tr')).map(cells));
        test.parameterCount = buttons.length;
        if (!buttons.length) result.warnings.push({path: test.sourcePath, message: 'No normal-value editor found; check whether this test has no parameters or the page layout differs.'});
        for (const button of buttons) {
          if (state.stopped) break;
          const field = {name: button.getAttribute('data-popup-title').replace(/^Normal value -\s*/, ''), rowCells: cells(button.closest('tr')), sourcePath: button.getAttribute('data-url')};
          test.parameters.push(field);
          try {
            const url = safeUrl(field.sourcePath, fieldPath);
            field.id = url.pathname.split('/')[3];
            field.normalValue = parseRanges(await read(url.pathname, fieldPath));
          } catch (e) { field.error = String(e.message || e); result.errors.push({path: field.sourcePath, message: field.error}); }
        }
      } catch (e) { test.error = String(e.message || e); result.errors.push({path: test.sourcePath, message: test.error}); }
    }
    if (!state.stopped) {
      for (const kind of ['lab_test_panels', 'test_packages']) {
        try {
          const doc = await read(prefix + kind, listPath);
          const target = kind === 'lab_test_panels' ? result.panels : result.packages;
          const rows = Array.from(doc.querySelectorAll('tr')).filter(row => row.cells.length > 1 && row.querySelector('td'));
          for (const row of rows) {
            const item = {rowId: row.id || null, catalogCells: cells(row)}; target.push(item);
            if (kind === 'lab_test_panels') {
              const link = row.querySelector('[data-popup-title="View test panel"][data-url]');
              if (!link) { result.warnings.push({row: item.rowId, message: 'Panel detail link not found'}); continue; }
              try {
                const url = safeUrl(link.getAttribute('data-url'), panelPath);
                item.sourcePath = url.pathname;
                const detail = await read(url.pathname, panelPath);
                item.members = Array.from(detail.querySelectorAll('tr[id^="lab_test_panel_"]')).map(member => ({testId: member.id.replace('lab_test_panel_', ''), cells: cells(member)}));
                if (!item.members.length) result.warnings.push({path: item.sourcePath, message: 'No ordered panel members parsed'});
              } catch (e) { item.error = String(e.message || e); result.errors.push({row: item.rowId, message: item.error}); }
            }
          }
          if (!rows.length) result.warnings.push({path: prefix + kind, message: 'No list rows found; inspect this page manually.'});
        } catch (e) { result.errors.push({path: prefix + kind, message: String(e.message || e)}); }
      }
    }
  } finally {
    state.running = false; result.finishedAt = new Date().toISOString();
    result.counts = {tests: result.tests.length, parameters: result.tests.reduce((n, test) => n + test.parameters.length, 0), panels: result.panels.length, packages: result.packages.length, errors: result.errors.length, warnings: result.warnings.length};
    console.log('Export finished:', result.counts, 'Stopped:', state.stopped, 'Saving JSON.');
    state.save();
  }
})();

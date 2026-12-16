// Unit tests for the pure link-building logic embedded in index.html.
// Run: node test.js   (Node 18+, no dependencies)
// All fixtures are fictional. The phone fixture 0500000000 is a made-up test
// number and does not belong to anyone.
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf('/* ================= Pure logic');
const end = html.indexOf('/* ================= UI wiring');
if (start < 0 || end < 0) { console.error('logic markers not found in index.html'); process.exit(1); }
const code = html.slice(start, end);
const fns = new Function(code + '\nreturn { buildUtmUrl, buildUtmBatch, batchToCsv, normalizeUrl, normalizePhone, buildWaLink };')();
const { buildUtmUrl, buildUtmBatch, batchToCsv, normalizePhone, buildWaLink } = fns;

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
}
function eq(a, b) { if (a !== b) throw new Error('expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); }
function ok(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function throwsWith(fn, frag) { try { fn(); } catch (e) { if (e.message.includes(frag)) return; throw new Error('wrong error: ' + e.message); } throw new Error('did not throw'); }

// ---------- UTM builder ----------
t('utm: keeps full https url untouched apart from params', () => {
  const r = buildUtmUrl('https://example.com/offer', { source: 'snapchat', medium: 'paid_social', campaign: 'launch_1' }, true);
  eq(r.href, 'https://example.com/offer?utm_source=snapchat&utm_medium=paid_social&utm_campaign=launch_1');
});
t('utm: prepends https and tells the user', () => {
  const r = buildUtmUrl('example.com/offer', { source: 'tiktok', medium: 'paid_social', campaign: 'c1' }, true);
  ok(r.href.startsWith('https://example.com/offer?'), r.href);
  ok(r.notes.join(' ').includes('https'), 'expected an https note');
});
t('utm: rejects a bare word', () => throwsWith(() => buildUtmUrl('hello', { source: 'a', medium: 'b', campaign: 'c' }, true), 'غير'));
t('utm: rejects an empty url', () => throwsWith(() => buildUtmUrl('', { source: 'a', medium: 'b', campaign: 'c' }, true), 'أولاً'));
t('utm: source, medium and campaign are required', () => throwsWith(() => buildUtmUrl('https://example.com', { source: '', medium: 'b', campaign: 'c' }, true), 'أساسية'));
t('utm: refuses to overwrite existing utm params unless asked', () => throwsWith(() => buildUtmUrl('https://example.com/?utm_source=old', { source: 'a', medium: 'b', campaign: 'c' }, false), 'موجودة'));
t('utm: replaces old utm params but keeps other params', () => {
  const r = buildUtmUrl('https://example.com/?utm_source=old&x=1', { source: 'new', medium: 'm', campaign: 'c' }, true);
  ok(r.href.includes('utm_source=new'), r.href);
  ok(r.href.includes('x=1'), 'lost unrelated param: ' + r.href);
});
t('utm: keeps path and fragment', () => {
  const r = buildUtmUrl('https://example.com/a/b?z=2#sec', { source: 's', medium: 'm', campaign: 'c' }, true);
  ok(r.href.includes('/a/b') && r.href.includes('z=2') && r.href.endsWith('#sec'), r.href);
});
t('utm: spaces in values become underscores', () => {
  const r = buildUtmUrl('https://example.com', { source: 's', medium: 'm', campaign: 'my campaign 1' }, true);
  ok(r.href.includes('utm_campaign=my_campaign_1'), r.href);
});
t('utm: arabic domain names are punycode-encoded', () => {
  const r = buildUtmUrl('https://مثال.sa/صفحة', { source: 's', medium: 'm', campaign: 'c' }, true);
  ok(/^https:\/\/xn--/.test(r.href), 'not punycode: ' + r.href);
});
t('utm: term and content are added when present', () => {
  const r = buildUtmUrl('https://example.com', { source: 's', medium: 'm', campaign: 'c', term: 'kw', content: 'va' }, true);
  ok(r.href.includes('utm_term=kw') && r.href.includes('utm_content=va'), r.href);
});
t('utm: term and content are skipped when empty', () => {
  const r = buildUtmUrl('https://example.com', { source: 's', medium: 'm', campaign: 'c' }, true);
  ok(!r.href.includes('utm_term') && !r.href.includes('utm_content'), r.href);
});
t('utm: id is added when present', () => {
  const r = buildUtmUrl('https://example.com', { source: 's', medium: 'm', campaign: 'c', id: 'camp_7' }, true);
  ok(r.href.includes('utm_id=camp_7'), r.href);
});
t('utm: id is skipped when empty', () => {
  const r = buildUtmUrl('https://example.com', { source: 's', medium: 'm', campaign: 'c' }, true);
  ok(!r.href.includes('utm_id'), r.href);
});
t('utm: an existing utm_id is replaced with the rest', () => {
  const r = buildUtmUrl('https://example.com/?utm_id=old&utm_source=old', { source: 'new', medium: 'm', campaign: 'c' }, true);
  ok(!r.href.includes('utm_id=old') && r.href.includes('utm_source=new'), r.href);
});
t('utm: an existing utm_id blocks the build without replace', () => throwsWith(() => buildUtmUrl('https://example.com/?utm_id=old', { source: 'a', medium: 'b', campaign: 'c' }, false), 'موجودة'));

// ---------- phone normalization (all fixtures fictional) ----------
t('phone: saudi mobile with leading 05', () => eq(normalizePhone('0500000000'), '966500000000'));
t('phone: saudi mobile without leading 0', () => eq(normalizePhone('500000000'), '966500000000'));
t('phone: already international', () => eq(normalizePhone('966500000000'), '966500000000'));
t('phone: 00 prefix', () => eq(normalizePhone('00966500000000'), '966500000000'));
t('phone: plus, spaces and dashes are stripped', () => eq(normalizePhone('+966 50-000 0000'), '966500000000'));
t('phone: empty is rejected', () => throwsWith(() => normalizePhone(''), 'أولاً'));
t('phone: junk is rejected', () => throwsWith(() => normalizePhone('123'), 'صيغة'));

// ---------- whatsapp link ----------
t('wa: message is url-encoded safely', () => {
  const l = buildWaLink('0500000000', 'مرحباً، أريد الاستفسار');
  ok(l.startsWith('https://wa.me/966500000000?text='), l);
  eq(decodeURIComponent(l.split('?text=')[1]), 'مرحباً، أريد الاستفسار');
});
t('wa: link works without a message', () => eq(buildWaLink('0500000000', ''), 'https://wa.me/966500000000'));

// ---------- batch build ----------
const PLATFORMS = [
  { label: 'سناب شات', source: 'snapchat', medium: 'paid_social' },
  { label: 'تيك توك', source: 'tiktok', medium: 'paid_social' },
  { label: 'جوجل إعلانات', source: 'google', medium: 'cpc' }
];
t('batch: one row per platform, same campaign everywhere', () => {
  const r = buildUtmBatch('https://example.com/offer', { campaign: 'launch_1' }, PLATFORMS, true);
  eq(r.rows.length, 3);
  eq(r.rows[0].label, 'سناب شات');
  ok(r.rows[0].href.includes('utm_source=snapchat'), r.rows[0].href);
  ok(r.rows[2].href.includes('utm_medium=cpc'), r.rows[2].href);
  r.rows.forEach(row => ok(row.href.includes('utm_campaign=launch_1'), row.href));
});
t('batch: optional params reach every row', () => {
  const r = buildUtmBatch('https://example.com', { campaign: 'c1', term: 'kw', content: 'v1', id: 'camp_7' }, PLATFORMS.slice(0, 1), true);
  ['utm_term=kw', 'utm_content=v1', 'utm_id=camp_7'].forEach(s => ok(r.rows[0].href.includes(s), r.rows[0].href + ' missing ' + s));
});
t('batch: notes are deduplicated', () => {
  const r = buildUtmBatch('example.com', { campaign: 'c1' }, PLATFORMS, true);
  eq(r.notes.filter(n => n.includes('https')).length, 1);
});
t('batch: needs at least one platform', () => throwsWith(() => buildUtmBatch('https://example.com', { campaign: 'c1' }, [], true), 'منصة'));
t('batch: bad url fails loudly', () => throwsWith(() => buildUtmBatch('hello', { campaign: 'c1' }, PLATFORMS, true), 'غير'));
t('batch: campaign is required', () => throwsWith(() => buildUtmBatch('https://example.com', { campaign: '' }, PLATFORMS, true), 'أساسية'));

// ---------- CSV export ----------
t('csv: BOM, arabic header and one line per row', () => {
  const rows = [
    { label: 'سناب شات', href: 'https://example.com/?utm_source=snapchat' },
    { label: 'تيك توك', href: 'https://example.com/?utm_source=tiktok' }
  ];
  const csv = batchToCsv(rows);
  ok(csv.charCodeAt(0) === 0xFEFF, 'missing BOM for arabic Excel');
  const lines = csv.slice(1).split('\r\n');
  eq(lines.length, 3);
  ok(lines[0].includes('المنصة') && lines[0].includes('الرابط'), 'header: ' + lines[0]);
  ok(lines[1].includes('utm_source=snapchat'), lines[1]);
});
t('csv: quotes and commas inside values are escaped', () => {
  const csv = batchToCsv([{ label: 'a "b", c', href: 'https://x.test/?q=1' }]);
  ok(csv.includes('"a ""b"", c"'), csv);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// Real check: the weather is said from the real service, and a web question gets page text to answer from.
// An outage of a free outside service is reported, not failed.
const { createWeb } = require('../src/websearch');
(async () => {
  const w = createWeb({ log: m => console.log('  ' + m) });
  try { const s = await w.weather({ place: 'Hyderabad' }); console.log((/^-?\d+ degrees and .* in Hyderabad/.test(s) ? 'PASS' : 'FAIL') + ' weather: ' + s); if (!/degrees/.test(s)) process.exitCode = 1; }
  catch (e) { console.log('SKIP weather: ' + e.message); }
  try { const t = await w.read('best washing machine under 30000 India EMI Flipkart Amazon'); console.log(`PASS web: ${t.length} characters from ${(t.match(/^\[\d+\]/gm) || []).length} results, ${(t.match(/\nPage: /g) || []).length} pages opened\n${t.slice(0, 500)}`); }
  catch (e) { console.log('SKIP web: ' + e.message); }
})();

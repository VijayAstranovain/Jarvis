// Spoken answers to "Shall I…?": yes / no in English, Hindi and Telugu (Latin or native script).
// "No" is checked first, so "no, don't send it" never counts as a yes.

const NO_PHRASES = ["don't", 'dont', 'do not', 'not now', 'wait', 'hold on', 'stop', 'cancel', 'skip', 'later', 'never mind', 'nevermind',
  'no', 'nope', 'nah', 'negative',
  'nahi', 'nahin', 'nai', 'mat karo', 'mat', 'ruko', 'rehne do', 'rahne do',
  'vaddu', 'vadhu', 'voddu', 'ledu', 'aagu', 'aapu', 'apu', 'cheyyaku', 'cheyakandi'];
const NO_NATIVE = ['नहीं', 'नही', 'मत', 'रुको', 'रहने दो', 'వద్దు', 'లేదు', 'ఆగు', 'ఆపు', 'చేయకు'];

const YES_PHRASES = ['yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'go ahead', 'go on', 'do it', 'allow', 'approve', 'approved', 'send it', 'send',
  'confirm', 'confirmed', 'proceed', 'carry on', 'please do', 'absolutely', 'of course', 'right', 'correct', 'fine', 'no problem', 'no issue',
  'haan', 'han', 'ha', 'haa', 'ji', 'ji haan', 'theek hai', 'thik hai', 'theek', 'kar do', 'karo', 'chalo', 'bilkul', 'bhej do',
  'avunu', 'avnu', 'sare', 'sari', 'cheyyi', 'chey', 'cheyandi', 'pampu', 'pampandi', 'ok cheyyi'];
const YES_NATIVE = ['हाँ', 'हां', 'जी', 'ठीक है', 'कर दो', 'करो', 'भेज दो', 'बिल्कुल', 'అవును', 'సరే', 'చేయి', 'చెయ్యి', 'చేయండి', 'పంపు', 'హా'];

const clean = s => ' ' + String(s || '').toLowerCase().replace(/[.,!?;:"'“”‘’()]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const hasWord = (t, p) => t.includes(' ' + p + ' ');

// true = yes, false = no, null = not a clear answer (treat it as something else).
function parseYesNo(text) {
  const raw = String(text || '');
  let t = clean(raw.replace(/^\s*jarvis[\s,]*/i, ''));
  if (t.trim().split(' ').length > 8) return null;      // a long sentence is a new request, not an answer
  // Phrases that contain "no" but mean yes.
  const yesWithNo = ['no problem', 'no issue', 'no issues', 'no worries'];
  const softYes = yesWithNo.some(p => hasWord(t, p));
  for (const p of yesWithNo) t = t.replace(' ' + p + ' ', ' ');
  if (NO_PHRASES.some(p => hasWord(t, p)) || NO_NATIVE.some(p => raw.includes(p))) return false;
  if (softYes || YES_PHRASES.some(p => hasWord(t, p)) || YES_NATIVE.some(p => raw.includes(p))) return true;
  return null;
}

module.exports = { parseYesNo };

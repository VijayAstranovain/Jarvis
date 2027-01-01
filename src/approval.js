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
  // "Yes, I said to you, why are you asking again?" is a yes, and a cross one.
  if (/^ (?:yes|yeah|yep) (?:.* )?(?:i (?:already )?(?:said|told)|why (?:you are|are you|do you|you) (?:keep )?ask\w*)/.test(t) && t.trim().split(' ').length < 16 && !/\b(no|not|don ?t|but)\b/.test(t)) return true;
  if (t.trim().split(' ').length > 8) return null;      // a long sentence is a new request, not an answer
  // Phrases that contain "no" but mean yes.
  const yesWithNo = ['no problem', 'no issue', 'no issues', 'no worries'];
  const softYes = yesWithNo.some(p => hasWord(t, p));
  for (const p of yesWithNo) t = t.replace(' ' + p + ' ', ' ');
  if (NO_PHRASES.some(p => hasWord(t, p)) || NO_NATIVE.some(p => raw.includes(p))) return false;
  if (YES_NATIVE.some(p => raw.includes(p))) return true;
  if (!softYes && !YES_PHRASES.some(p => hasWord(t, p))) return null;
  // "What time is it right now" has "right" in it and is no yes (31 Dec sandbox: it approved a delete). A yes is a sentence
  // that is only that, or one that begins with a plain yes and changes nothing.
  if (/\b(but|except|instead|first|change|only|after|later|tomorrow|wait|what|who|where|when|how|which|why)\b/.test(t)) return null;
  if (/^ (?:ok |okay |hey |so |oh |uh |um )*(?:yes|yeah|yep|yup|haan|avunu|avnu) /.test(t)) return true;
  let rest = t; for (const p of [...YES_PHRASES].sort((x, y) => y.length - x.length)) while (hasWord(rest, p)) rest = rest.replace(' ' + p + ' ', ' ');
  rest = rest.replace(/\b(jarvis|sir|please|now|then|just|you|can|may|i|said|to|it|that|this|him|her|them|the|send|run|and|so|oh|uh|um|all|with|go|bro|boss|na|andi|ji)\b/g, ' ').trim();
  if (!rest) return true;
  return null;
}

module.exports = { parseYesNo };

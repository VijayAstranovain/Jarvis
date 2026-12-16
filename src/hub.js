// The accounts hub: Jarvis reads across every connected account and acts on them (always after your OK).
const mail = require('./services/mail');
const github = require('./services/github');
const azure = require('./services/azure');
const hostinger = require('./services/hostinger');

function createHub({ store, summarize, log = () => {}, onMail = () => {} }) {
  let lastMail = [];   // what Jarvis last read out, so "reply to the second one" works: refs E1, E2…

  const pick = (type, label, { one = false } = {}) => {
    const found = store.find(type, label);
    const names = { email: 'mailbox', github: 'GitHub account', azure: 'Azure subscription', hostinger: 'Hostinger account' };
    if (!found.length) throw new Error(store.list(type).length ? `I couldn't find a ${names[type]} called "${label}".` : `No ${names[type]} is connected yet. Say "open accounts" to add one.`);
    if (one && found.length > 1 && (!label || label === 'all')) throw new Error(`Which ${names[type]}? You have ${found.length}: ${found.slice(0, 5).map(a => a.label).join(', ')}${found.length > 5 ? '…' : ''}.`);
    if (one && found.length > 1) throw new Error(`"${label}" matches ${found.length} ${names[type]}s: ${found.slice(0, 4).map(a => a.label).join(', ')}. Which one?`);
    return one ? [found[0]] : found;
  };

  const note = failed => failed.length ? ` (${failed.length} couldn't be read: ${failed.slice(0, 3).map(f => `${f.account}, ${f.error}`).join('; ')})` : '';

  function remember(list) {
    lastMail = list.slice(0, 40).map((m, i) => ({ ...m, ref: 'E' + (i + 1) }));
    try { onMail(lastMail); } catch {}   // e.g. a lead he contacted wrote back (#26)
    return lastMail;
  }

  return {
    get lastMail() { return lastMail; },
    // Short list for the brain so it can say "reply to E3".
    mailContext() { return lastMail.slice(0, 15).map(m => `${m.ref}: from ${m.from} to ${m.mailbox}, "${m.subject}"`).join('\n'); },

    async triage({ account = 'all', hours = 24 } = {}) {
      const accs = pick('email', account);
      const { results, failed } = await mail.acrossAccounts(accs, id => store.secret(id), (a, pw) => mail.unread(a, pw, { hours: Math.min(168, Number(hours) || 24) }));
      failed.forEach(f => log(`mail ${f.account}: ${f.error}`));
      results.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const list = remember(results);
      if (!list.length) return `No unread mail in the last ${hours} hours across ${accs.length} mailbox${accs.length > 1 ? 'es' : ''}.${note(failed)}`;
      const text = list.map(m => `${m.ref} [${m.mailbox}] ${m.date.slice(0, 16)} from ${m.from}: ${m.subject} | ${m.snippet}`).join('\n');
      const spoken = await summarize('unread email across all mailboxes', text,
        'Say how many unread there are, then name the few that really need attention (with their ref like E3), and group the rest (newsletters, notifications) in one phrase.');
      return spoken + note(failed);
    },

    // Unread mail from every mailbox, kept for "reply to E3", without a spoken summary (#29 support answers).
    async unreadMail({ hours = 48 } = {}) {
      if (!store.list('email').length) return [];
      const { results, failed } = await mail.acrossAccounts(pick('email', 'all'), id => store.secret(id), (a, pw) => mail.unread(a, pw, { hours: Math.min(168, Number(hours) || 48) }));
      failed.forEach(f => log(`mail ${f.account}: ${f.error}`));
      results.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return remember(results);
    },

    async search({ account = 'all', query = '' } = {}) {
      if (!query.trim()) throw new Error('What should I search for?');
      const accs = pick('email', account);
      const { results, failed } = await mail.acrossAccounts(accs, id => store.secret(id), (a, pw) => mail.search(a, pw, query));
      results.sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const list = remember(results);
      if (!list.length) return `Nothing found for "${query}".${note(failed)}`;
      return (await summarize(`email matching "${query}"`, list.map(m => `${m.ref} [${m.mailbox}] ${m.date.slice(0, 10)} from ${m.from}: ${m.subject} | ${m.snippet}`).join('\n'),
        'Answer what was found, mentioning refs like E2.')) + note(failed);
    },

    // A few of his own sent emails from every mailbox, to learn how he writes (#84).
    async sentSamples({ perBox = 15 } = {}) {
      const accs = store.list('email');
      if (!accs.length) return [];
      const { results, failed } = await mail.acrossAccounts(accs, id => store.secret(id), (a, pw) => mail.sent(a, pw, { limit: perBox }), { timeoutMs: 60000 });
      failed.forEach(f => log(`sent mail ${f.account}: ${f.error}`));
      return results;
    },

    // Bill and GST mails of one month from every mailbox (#25). A mailbox that can't be read is named, not fatal.
    async invoiceMails({ since, before } = {}) {
      const accs = pick('email', 'all');
      const { results, failed } = await mail.acrossAccounts(accs, id => store.secret(id), (a, pw) => mail.invoices(a, pw, { since, before }), { timeoutMs: 120000 });
      failed.forEach(f => log(`invoices ${f.account}: ${f.error}`));
      if (!results.length && failed.length === accs.length) throw new Error(`I couldn't read your mail: ${failed[0].error}.`);
      return results;
    },

    async send({ account, to, subject = '', body = '' } = {}) {
      if (!to) throw new Error('Who should it go to?');
      const [acc] = pick('email', account, { one: true });
      await mail.send(acc, store.secret(acc.id), { to, subject, body });
      return `Sent from ${acc.meta.email} to ${to}.`;
    },

    async reply({ ref, body = '' } = {}) {
      let m = lastMail.find(x => x.ref.toLowerCase() === String(ref || '').toLowerCase());
      // "the latest mail from Ravi": find Ravi in what was read out, else search for him.
      const who = (String(ref || '').match(/from\s+([\w.@-]+)/i) || [])[1];
      if (!m && who) {
        const hit = list => list.filter(x => String(x.from + ' ' + x.fromAddress).toLowerCase().includes(who.toLowerCase())).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
        m = hit(lastMail);
        if (!m) { await this.search({ query: who }).catch(() => ''); m = hit(lastMail); }
      }
      if (!m) throw new Error(`I don't have an email ${ref || ''} in front of me. Ask me to check mail first.`);
      return this.replyTo(m, body);
    },

    // A reply to a mail Jarvis kept the details of: { accountId, fromAddress, subject, messageId }.
    async replyTo(m, body = '') {
      const acc = store.get(m.accountId);
      if (!acc) throw new Error('That mailbox was removed.');
      if (!m.fromAddress) throw new Error("I don't have the sender's address.");
      const subject = /^re:/i.test(m.subject || '') ? m.subject : 'Re: ' + (m.subject || '');
      await mail.send(acc, store.secret(acc.id), { to: m.fromAddress, subject, body, inReplyTo: m.messageId, references: m.messageId });
      return `Replied to ${m.fromAddress} from ${acc.meta.email}.`;
    },

    async githubOverview({ account = 'all' } = {}) {
      const accs = pick('github', account);
      const parts = await Promise.all(accs.map(async a => {
        try {
          const o = await github.overview(store.secret(a.id));
          const line = (k, xs) => xs.length ? `${k}: ${xs.map(i => `${i.repo}#${i.number} ${i.title}`).join('; ')}` : '';
          return `[${a.label}] ` + [line('review requests', o.reviews), line('my open PRs', o.myPRs), line('assigned issues', o.assigned),
            o.notifications.length ? `${o.notifications.length} notifications: ` + o.notifications.slice(0, 8).map(n => `${n.repo} ${n.type} ${n.title} (${n.reason})`).join('; ') : ''].filter(Boolean).join('\n') || 'nothing open';
        } catch (e) { return `[${a.label}] could not read: ${e.message}`; }
      }));
      return summarize('GitHub across accounts', parts.join('\n\n'), 'Lead with what needs action (reviews waiting, failing or blocked work), with repo and number.');
    },

    async githubDo({ account, ...rest } = {}) {
      const [acc] = pick('github', account, { one: true });
      return github.act(store.secret(acc.id), rest);
    },

    async azureOverview({ account = 'all' } = {}) {
      const accs = pick('azure', account);
      const parts = await Promise.all(accs.map(async a => {
        try {
          const o = await azure.overview(a.meta.subscriptionId);
          const vms = Array.isArray(o.vms) ? o.vms.map(v => `${v.name} (${v.group}) ${v.power || ''}`).join('; ') || 'none' : o.vms.error;
          // "Is my site up?" — Azure's state plus a real visit to each site.
          const probe = async h => { try { const r = await fetch('https://' + h, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000) }); return r.status < 500 ? `answers ${r.status}` : `ERROR ${r.status}`; } catch (e) { return 'NOT ANSWERING'; } };
          const apps = Array.isArray(o.apps) ? (await Promise.all(o.apps.map(async w => `${w.name} (${w.group}) ${w.state}${w.host ? ', site ' + await probe(w.host) : ''}`))).join('; ') || 'none' : o.apps.error;
          return `[${a.label}] VMs: ${vms}\nWeb apps: ${apps}\nResources: ${Object.entries(o.resourceCounts).map(([k, n]) => `${n} ${k}`).join(', ')}`;
        } catch (e) { return `[${a.label}] could not read: ${e.message}`; }
      }));
      return summarize('Azure across subscriptions', parts.join('\n\n'), 'Lead with anything stopped, failed or costing money while idle.');
    },

    async azureDo({ account, ...rest } = {}) {
      const [acc] = pick('azure', account, { one: true });
      return azure.act(acc.meta.subscriptionId, rest);
    },

    async hostingOverview({ account = 'all' } = {}) {
      const accs = pick('hostinger', account);
      const parts = await Promise.all(accs.map(async a => {
        try {
          const o = await hostinger.overview(store.secret(a.id));
          const doms = Array.isArray(o.domains) ? o.domains.map(d => `${d.domain} ${d.status}${d.expires ? ' expires ' + d.expires.slice(0, 10) : ''}${d.expiringSoon ? ' (SOON)' : ''}`).join('; ') : o.domains.error;
          const vps = Array.isArray(o.vps) ? o.vps.map(v => `#${v.id} ${v.hostname} ${v.state}`).join('; ') || 'none' : o.vps.error;
          const sites = Array.isArray(o.websites) ? `${o.websites.length} websites` : o.websites.error;
          return `[${a.label}] Domains: ${doms}\nVPS: ${vps}\n${sites}`;
        } catch (e) { return `[${a.label}] could not read: ${e.message}`; }
      }));
      return summarize('Hostinger hosting', parts.join('\n\n'), 'Lead with domains expiring soon and any VPS that is not running.');
    },

    async hostingDo({ account, ...rest } = {}) {
      const [acc] = pick('hostinger', account, { one: true });
      return hostinger.act(store.secret(acc.id), rest);
    }
  };
}

module.exports = { createHub };

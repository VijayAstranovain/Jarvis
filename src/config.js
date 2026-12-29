// Loads and saves Jarvis settings and memory in the user's AppData folder.
const fs = require('fs');
const path = require('path');

const DEFAULTS = require('../config.example.json');

function create(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const configPath = path.join(dir, 'config.json');
  const memoryPath = path.join(dir, 'memory.json');

  function readJSON(p, fallback) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
  }

  function load() {
    if (!fs.existsSync(configPath)) fs.writeFileSync(configPath, JSON.stringify(DEFAULTS, null, 2));
    const user = readJSON(configPath, {});
    return { ...DEFAULTS, ...user, radar: { ...DEFAULTS.radar, ...(user.radar || {}) } };
  }

  function loadMemory() {
    const m = readJSON(memoryPath, {});
    return { facts: Array.isArray(m.facts) ? m.facts : [], history: Array.isArray(m.history) ? m.history : [], people: Array.isArray(m.people) ? m.people : [], chatNames: m.chatNames && typeof m.chatNames === 'object' ? m.chatNames : {} };
  }

  function saveMemory(m) {
    const trimmed = { facts: m.facts.slice(-3000), history: m.history.slice(-40), people: m.people || [], chatNames: m.chatNames || {} };   // every line also stays in src/life.js
    fs.writeFileSync(memoryPath, JSON.stringify(trimmed, null, 2));
  }

  function save(cfg) { fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2)); }

  return { dir, configPath, memoryPath, load, save, loadMemory, saveMemory };
}

module.exports = { create };

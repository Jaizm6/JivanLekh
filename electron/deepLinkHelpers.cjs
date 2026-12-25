/**
 * Pure deep-link and external handoff URL validation helpers shared by Electron main process
 * and Vitest unit tests. Never logs URLs or personal note data.
 */

function extractDeepLinkFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  for (let i = 0; i < argv.length; i += 1) {
    const raw = typeof argv[i] === 'string' ? argv[i].trim() : '';
    if (!raw || raw.length > 2048) continue;
    if (!raw.toLowerCase().startsWith('jivanlekh://')) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol.toLowerCase() === 'jivanlekh:') {
        return parsed.toString();
      }
    } catch {
      // Ignore malformed deep link argv entries
    }
  }
  return null;
}

function isAllowedExternalHandoffUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 8192) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      parsed.hostname.toLowerCase() === 'localhost'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

module.exports = {
  extractDeepLinkFromArgv,
  isAllowedExternalHandoffUrl,
};

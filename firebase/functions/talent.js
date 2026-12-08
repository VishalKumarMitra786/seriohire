// Pure helpers for seeker ("I am looking for work") posts. No Firebase imports, so they are unit tested directly.
const LIMITS = { skillsMax: 10, skillLen: 30, perDay: 2, days: 30, invitesPerDay: 20, freeInvitedApps: 2, listMax: 100 };

// "React, Node.js ,  react" -> ['React', 'Node.js'] (trimmed, de-duplicated ignoring case, capped).
function cleanSkills(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(',');
  const seen = new Set(); const out = [];
  for (const s of raw) {
    const t = String(s).trim().replace(/\s+/g, ' ').slice(0, LIMITS.skillLen); const k = t.toLowerCase();
    if (!t || seen.has(k)) continue; seen.add(k); out.push(t);
    if (out.length >= LIMITS.skillsMax) break;
  }
  return out;
}

// People who recently lost a job come first, then newest. Only open, unexpired posts are listed.
function visibleTalent(list, now = Date.now()) {
  return list.filter((t) => t && t.open === true && Number.isFinite(t.expires) && t.expires > now)
    .sort((a, b) => (b.laidOff === true) - (a.laidOff === true) || b.created - a.created);
}

// Keyword match over headline, skills, about and location.
function matchesTalent(t, q = '', loc = '') {
  const hay = `${t.headline} ${(t.skills || []).join(' ')} ${t.about || ''}`.toLowerCase();
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((w) => hay.includes(w)) && (!loc || String(t.location || '').toLowerCase().includes(String(loc).toLowerCase()));
}

// What a poster is allowed to see: never the email or uid of the seeker; contact happens through an application.
function publicTalent(id, t) {
  return { id, headline: t.headline, location: t.location, skills: t.skills || [], about: t.about || '', currency: t.currency || '', expected: t.expected || 0,
    laidOff: t.laidOff === true, ownerName: t.ownerName, created: t.created, ...(t.unclaimed === true ? { unclaimed: true } : {}) }; // R26: labelled while unclaimed
}

// An application that answers an invitation is free for the first N per seeker (counter kept server-side on the user doc).
function freeInviteAvailable(user, invite, uid) {
  return !!user && !!invite && invite.talentOwner === uid && (Number(user.freeInvitedApps) || 0) < LIMITS.freeInvitedApps;
}

module.exports = { freeInviteAvailable, LIMITS, cleanSkills, visibleTalent, matchesTalent, publicTalent };

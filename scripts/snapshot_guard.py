"""Review a freshly scraped city snapshot before it replaces the last good one.

A match is identified by (category, home, away), so a changed date is not a loss.
Any previously known match that is absent and not explained by a current
filtering rule holds the snapshot until an operator accepts that exact set.
"""
import hashlib
import json
from collections import Counter

MATCH_FIELDS = ("date", "category", "group", "home_team", "away_team")


def _norm(value):
    return " ".join((value or "").replace("İ", "i").replace("I", "ı").casefold().split())


def _pairing(match):
    return match.get("category") or "", _norm(match.get("home_team")), _norm(match.get("away_team"))


def review_snapshot(city, previous, matches, standings, explains_match=lambda match: False,
                    explains_table=lambda key: False, season_cutoff="2026-08-01", renamed=None):
    """Return {held, missing, explained, standings_lost, fingerprint}.

    `renamed` is the previous match list with today's team names, in the same order.
    A match is present if either its stored or its renamed pairing is still there.
    """
    previous = previous or {}
    old = [m for m in previous.get("matches") or [] if (m.get("date") or "") >= season_cutoff]
    missing, explained, standings_lost = [], [], []

    if old or not previous.get("matches"):  # yalnızca eski sezon varsa korunacak veri yok
        available = Counter(map(_pairing, matches))
        aliases = {id(m): r for m, r in zip(previous.get("matches") or [], renamed or [])}
        unmatched = []
        for match in old:  # önce birebir adlar, kalanlar için güncel eşlemeler
            pairing = _pairing(match)
            if available[pairing]:
                available[pairing] -= 1
            else:
                unmatched.append(match)
        for match in unmatched:
            pairing = _pairing(aliases.get(id(match), match))
            if available[pairing]:
                available[pairing] -= 1
                continue
            summary = {field: match.get(field) for field in MATCH_FIELDS}
            (explained if explains_match(match) else missing).append(summary)
        if not standings:
            standings_lost = sorted(k for k in previous.get("standings") or {} if not explains_table(k))

    held = bool(missing or standings_lost)
    fingerprint = None
    if held:
        identity = [city, sorted([str(m[f]) for f in MATCH_FIELDS] for m in missing), standings_lost]
        fingerprint = hashlib.sha256(json.dumps(identity, ensure_ascii=False).encode("utf-8")).hexdigest()[:12]
    return {"held": held, "missing": missing, "explained": explained,
            "standings_lost": standings_lost, "fingerprint": fingerprint}

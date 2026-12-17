#!/usr/bin/env python3
"""Rechtschreib-Hilfe für den Fundus (wird von der automatischen Prüfung benutzt).

  python3 rechtschreibung.py export  > offen.json
      Schreibt alle Teile, die seit der letzten Prüfung neu sind oder geändert wurden,
      mit ihren Textfeldern als JSON aus.

  FUNDUS_KEY=... python3 rechtschreibung.py apply offen.json korrekturen.json
      korrekturen.json: { "<id>": { "n": "...", "f": { "farbe": "..." }, "x": [["Feld", "Inhalt"], ...] } }
      Nur geänderte Felder angeben. Alle Teile aus offen.json werden danach als geprüft
      markiert (Feld "rc"). Teile, die inzwischen in der App geändert wurden, werden übersprungen.

Der Schlüssel (FUNDUS_KEY) steht absichtlich nicht im Repository.
"""
import json
import os
import ssl
import sys
import urllib.request

DB = 'https://probenplan-arche-default-rtdb.firebaseio.com/fundus'
TEXT_FIELDS = ['farbe', 'material', 'merkmale', 'pflege', 'getragen', 'standort', 'zustand', 'notiz', 'groesse']


def ctx():
    for p in (os.environ.get('SSL_CERT_FILE'), os.environ.get('REQUESTS_CA_BUNDLE'), '/root/.ccr/ca-bundle.crt'):
        if p and os.path.exists(p):
            return ssl.create_default_context(cafile=p)
    return ssl.create_default_context()


def req(path, method='GET', body=None):
    data = None if body is None else json.dumps(body).encode()
    r = urllib.request.Request(DB + path + '.json', data=data, method=method)
    with urllib.request.urlopen(r, context=ctx(), timeout=60) as res:
        return json.loads(res.read() or b'null')


def export():
    items = req('/pub/items') or {}
    cats = req('/pub/cats') or {}
    out = {}
    for iid, it in items.items():
        if it.get('rc', 0) >= it.get('u', 0) and it.get('rc'):
            continue
        out[iid] = {
            'u': it.get('u', 0),
            'kategorie': (cats.get(it.get('c'), {}) or {}).get('n', ''),
            'n': it.get('n', ''),
            'f': {k: v for k, v in (it.get('f') or {}).items() if k in TEXT_FIELDS},
            'x': it.get('x') or [],
        }
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
    print(f'\n# {len(out)} Teile zu prüfen', file=sys.stderr)


def apply(offen_path, korr_path):
    key = os.environ.get('FUNDUS_KEY', '').strip()
    if not key:
        sys.exit('FUNDUS_KEY fehlt')
    offen = json.load(open(offen_path))
    korr = json.load(open(korr_path)) if korr_path else {}
    items = req('/pub/items') or {}
    body = {'wk': {'k': key, 't': {'.sv': 'timestamp'}}}
    changed = 0
    for iid, old in offen.items():
        cur = items.get(iid)
        if not cur or cur.get('u', 0) != old.get('u', 0):
            print(f'übersprungen (inzwischen geändert/gelöscht): {iid}', file=sys.stderr)
            continue
        c = korr.get(iid) or {}
        if c.get('n') and c['n'] != cur.get('n'):
            body[f'pub/items/{iid}/n'] = c['n']
            print(f'{cur.get("n")!r} -> {c["n"]!r}')
            changed += 1
        for k, v in (c.get('f') or {}).items():
            if k in TEXT_FIELDS and isinstance(v, str) and v != (cur.get('f') or {}).get(k):
                body[f'pub/items/{iid}/f/{k}'] = v
                print(f'  [{cur.get("n")}] {k}: {(cur.get("f") or {}).get(k)!r} -> {v!r}')
                changed += 1
        if isinstance(c.get('x'), list) and c['x'] != (cur.get('x') or []) and len(c['x']) == len(cur.get('x') or []):
            body[f'pub/items/{iid}/x'] = c['x']
            print(f'  [{cur.get("n")}] weitere Felder: {cur.get("x")!r} -> {c["x"]!r}')
            changed += 1
        body[f'pub/items/{iid}/rc'] = {'.sv': 'timestamp'}
    if len(body) > 1:
        req('', 'PATCH', body)
    print(f'# {changed} Korrekturen, {len(body) - 1 - changed} Einträge geschrieben', file=sys.stderr)


if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == 'export':
        export()
    elif len(sys.argv) >= 3 and sys.argv[1] == 'apply':
        apply(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
    else:
        sys.exit(__doc__)

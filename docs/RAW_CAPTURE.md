# Raw row capture (private, off by default)

`scripts/match_source.py` can keep a private copy of what TVF sent during an ordinary scrape. It is evidence for future match-identity work. Nothing reads it back.

It is **off** unless `VOLLEY_CAPTURE_DIR` is set. It makes no extra request and changes no published file, ID, database or notification.

## What is stored

```
<folder>/<city>/<sha256>.json   one immutable snapshot per distinct content
<folder>/<city>/index.jsonl     one line per run: time, sha256, status, duplicate, chain
```

A snapshot holds the league lists the scraper read, each competition it saw (value, title, group, league code, season), and every match row's cell texts before filtering, including undated and unscored rows. Cell texts are trimmed. No page state, cookies, headers or environment values are stored.

`status` is `complete` only if every requested league returned its competition list and every requested competition a whole match table. Otherwise it is `partial`. Competitions are `read`, `malformed`, `no_table`, `not_read` or `skipped_by_rule`.

## Turning it on

Do not run a scrape just to collect a snapshot. Set the folder in the PowerShell window where you are about to run a scrape you would run anyway:

```powershell
$env:VOLLEY_CAPTURE_DIR = "$env:USERPROFILE\volley-private\captures"
```

Then run the scrape as usual (same command and arguments, keep the 60 minute cooldown). To turn capture off:

```powershell
Remove-Item Env:VOLLEY_CAPTURE_DIR
```

To check stored files, from the repository root (`[]` means intact):

```powershell
python -c "from scripts import match_source as m; print(m.verify(r'$env:USERPROFILE\volley-private\captures'))"
```

## Where the files live

- The folder must be an absolute path outside every Git checkout, or capture stays off. A city folder that is a junction or symlink, or a linked snapshot or index file, is refused.
- **Your own machine:** files stay until you delete them. There is no automatic retention or cleanup, and backups are yours to make.
- **GitHub-hosted runners:** the disk is discarded when the job ends, so anything captured there is lost. The workflows do not set the variable. Do not upload captures as artifacts or commit them: they are raw source data.

## Errors

Capture never fails or changes a scrape. Problems are logged as warnings containing `ham kayıt` (capture) or `ham satır` (rows).

## Limits

- İstanbul uses a separate parser and is not captured.
- Leagues and competitions the scraper does not request have no rows. Standings tables are not stored.
- A killed process stores nothing for that city. Run one scrape per folder at a time.
- The hash chain finds edits and gaps, not someone rewriting snapshot and index together.
- A link swapped in between the check and the write is not defended against.

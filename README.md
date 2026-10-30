# Hostinger code snapshot — 2026-10-30

Copy of all code that was live on the Hostinger account (Cloud Startup, `u306458086`) on 2026-10-30,
taken from the hPanel backup of 2026-10-30 10:49.

Not included (on purpose):
- `.env` files, `wp-config.php`, `.git` folders, SSH keys — secrets
- `vendor/`, `node_modules/` — reinstall with `composer install` / `npm install`
- Uploaded user files (`storage/app`, `uploads`), logs, caches, zip/sql dumps
- WordPress core, plugins and themes — see `diziel.com/WORDPRESS-INFO.md`

The full backup (all files + 8 MySQL databases) is kept offline, not in this repo.

## Where each site lives

| Site | Folder here | Original Git repo |
|---|---|---|
| diziel.com (WordPress) | `diziel.com/public_html` | — |
| newapi / api | `diziel.com/public_html/newapi` | Mohamedfathy2072/diziel |
| test | `diziel.com/public_html/test` | Mohamedfathy2072/diziel |
| newdashboard | `diziel.com/public_html/newdashboard` | Mohamedfathy2072/dash-diziel |
| pos | `diziel.com/public_html/pos` | Mohamedfathy2072/vendora |
| hr | `diziel.com/public_html/hr` | Snossy123/POS-API |
| oldweb, website, sensu, Deisl | `diziel.com/public_html/<name>` | — |
| ops.diziel.app | `ops.diziel.app` | — |
| newapi.diziel.com, api.diziel.com, navajowhite-pony-412656.hostingersite.com | same name | — |
| ~/newdashboard/Diziel-dash | `home-newdashboard/Diziel-dash` | Mohamedfathy2072/Diziel-dash |

## Server code that was NOT committed in the original repos

| Folder | Uncommitted on server |
|---|---|
| `newapi` | 119 modified + 94 new files (~10,300 lines added) |
| `newdashboard` | 7 modified + 17 new files, plus a git stash |
| `home-newdashboard/Diziel-dash` | 3 modified + 2 new files |
| `pos` | `.env` rename only, plus a git stash |
| `hr` | `composer.lock` only |
| `test` | nothing |

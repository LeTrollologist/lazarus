# LAZARUS 2.6.2

**Nation names are links.**

Every nation shown in the dashboard now opens its Politics & War page:

- Console queue
- Console recent transmissions
- Transmissions → Sent log

Links use `https://politicsandwar.com/nation/id=<id>`, open in a new tab, and
carry `rel="noopener noreferrer"`. Names without a valid id stay plain text.

## Verification

- Build, lint, and 96 tests pass.
- Front-end syntax checked; static files serve without a backend change.

## Upgrade

```powershell
git pull
npm install
npm start
```

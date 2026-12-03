# LAZARUS 2.2.1

**The whole lock row is clickable.**

2.2.0 put a circle button on each lock, but the hit target was only 24 px and the
label did nothing. 2.2.1 makes the entire row a button:

- click the circle **or** the lock's label to clear it;
- pending rows highlight on hover;
- completed rows are inert, so a stray click cannot clear another lock.

Everything else is unchanged: clearing auto-saves, the preview drops the note,
the server still refuses to sweep or send while any lock remains, and the
message keeps its permanent fan-project disclaimer.

## Update

```bash
git pull
npm install
npm start
```

Then hard-refresh the dashboard (`Ctrl+F5`). A tab opened before 2.2.0 will keep
running the old JavaScript and will not show the circles at all.

## Verification

- Clicked a lock's label: row turns done, count drops to 3 of 4, server reports
  3, preview loses that note.
- Clicked the completed row again: still 3, nothing else cleared.
- Restored all four afterwards; 66 tests and lint pass.

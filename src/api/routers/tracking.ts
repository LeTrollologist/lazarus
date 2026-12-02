import {Router} from 'express';

import analytics from '../../services/analytics';

const router = Router();

/** A 1x1 transparent GIF. */
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/**
 * Local open pixel. Campaign docs are only updated for ids that exist, so a
 * stranger cannot grow a campaign by hitting random URLs.
 */
router.get('/p/:id', async (req, res) => {
  const id = req.params.id.replace(/\.gif$/i, '');
  const known = await analytics.recordPixelOpen(id).catch(() => false);

  if (!known) {
    res.status(404).end();
    return;
  }

  res.setHeader('Content-Type', 'image/gif');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.send(PIXEL);
});

/** Click redirect: records the read, then forwards to the original URL. */
router.get('/l/:id', async (req, res) => {
  const destination = await analytics.recordLinkClick(req.params.id).catch(() => null);

  if (!destination) {
    res.status(404).type('text/plain').send('Unknown tracking link.');
    return;
  }

  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.redirect(302, destination);
});

export default router;

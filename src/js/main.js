import { initHttps } from './https.js';
import { initHeader } from './header.js';
import { initDialogs } from './ui.js';
import { initMenu } from './menu.js';
import { initSearch } from './search.js';
import { initWishlist } from './wishlist.js';
import { initBag } from './bag.js';
import { initShop } from './shop.js';
import { initForms } from './forms.js';
import { initConsent } from './analytics.js';
import { initMotion } from './motion.js';

initHttps();

document.documentElement.classList.add('js');

const safe = (fn) => {
  try {
    fn();
  } catch (error) {
    document.documentElement.classList.remove('has-motion');
    console.error('A script failed to start:', error);
  }
};

[
  initHeader,
  initDialogs,
  initMenu,
  initSearch,
  initWishlist,
  initBag,
  initShop,
  initForms,
  initConsent,
  initMotion,
].forEach(safe);

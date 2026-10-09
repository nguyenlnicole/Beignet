'use strict';
document.getElementById('session-menu').addEventListener('click', async () => {
  try { await window.hostIndicator.openMenu(); }
  catch { document.getElementById('session-menu').title = 'Unable to open menu. Close this indicator to disconnect.'; }
});

'use strict';
const MAX_CLIPBOARD_BYTES=32768;
function validClipboard(value){return typeof value==='string' && Buffer.byteLength(value,'utf8')<=MAX_CLIPBOARD_BYTES;}
module.exports={MAX_CLIPBOARD_BYTES,validClipboard};

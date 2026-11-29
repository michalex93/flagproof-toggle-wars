import {readFile,writeFile} from 'node:fs/promises';
import {loadReplays} from './replays.mjs';
const [html, reports]=await Promise.all([readFile(new URL('./index.html',import.meta.url),'utf8'),loadReplays()]);
const replays=JSON.stringify(reports).replaceAll('<','\\u003c');
await writeFile(new URL('FlagProof-offline.html',import.meta.url),html.replace('<script>','<script type="application/json" id="saved-replays">'+replays+'</script>\n<script>'));

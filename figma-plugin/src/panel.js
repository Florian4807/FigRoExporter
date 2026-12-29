import { $, all, configureSize, icon, send, state, selection, top } from './panel-state';
import { initCanvas, preview } from './canvas';
import { changeTab, initInspector, renderScreen, showInspection, thumb } from './inspector';
import { handle, initDialogs } from './dialogs';

for (const el of all('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
initCanvas();
initInspector();
initDialogs();
configureSize();
top();

window.addEventListener('message', (event) => {
  // Desktop nests the plugin in a bridge iframe. Replies come directly
  // from the Figma editor above that bridge, not necessarily from parent.
  const editor = event.source === window.top && event.origin === 'https://www.figma.com';
  if (event.source !== parent && !editor) return;
  const msg = event.data?.pluginMessage;
  if (!msg) return;
  switch (msg.type) {
    case 'init':
      state.config = msg;
      state.classes = msg.classes;
      $('#version').textContent = msg.version.split('.').slice(0, 2).join('.');
      break;
    case 'screen':
      renderScreen(msg);
      break;
    case 'selection':
      state.selectedIds = msg.selectedIds || [];
      selection(msg.candidate);
      if (msg.inspected !== state.focused) {
        state.focused = msg.inspected;
        showInspection(true);
      }
      break;
    case 'preview':
      if (msg.rev === state.rev) preview(msg.bytes);
      break;
    case 'thumbnail':
      if (msg.rev === state.rev) thumb(msg.id, msg.bytes);
      break;
    case 'asset':
      state.assets.set(msg.id, msg);
      if (state.tab === 'images' && !state.busy) changeTab('images');
      break;
    default:
      handle(msg);
  }
});
send('ready');

import { $, icon, state, send, error } from './panel-state';
import { reviewPage } from './handoff.mjs';

function pixels(picture) {
  // Re-encode only rendered pixels, never embed source image metadata.
  const canvas = document.createElement('canvas');
  const w = picture.naturalWidth,
    h = picture.naturalHeight;
  if (!w || !h || w > 2048 || h > 2048) throw Error('Preview unavailable.');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(picture, 0, 0);
  return canvas.toDataURL('image/png');
}

export function reviewDialog({ show, close, button, download }) {
  function stale() {
    show(
      'review-stale',
      'Refresh the artwork',
      '<p>FigRo needs a current preview of the pinned screen. Refresh it, then choose Save review again.</p>' +
        button('refresh-review', 'Refresh preview') +
        button('cancel-review-file', 'Cancel', 'soft'),
    );
    $('#refresh-review').onclick = () => {
      close();
      send('refresh');
    };
    $('#cancel-review-file').onclick = close;
  }
  function prepare() {
    if (state.busy || !state.root || $('#dialog').open) return;
    const picture = $('#picture');
    const { rev, root, counts, positionMode, applyAspectRatio, customSize } = state;
    if (!picture || picture.dataset.rev !== String(rev) || !picture.complete) return stale();
    let image;
    try {
      image = pixels(picture);
    } catch {
      return stale();
    }
    const mode = positionMode === 'offset' ? 'Pixels' : 'Scale';
    show(
      'review-file',
      'Save a screen review',
      '<p>One HTML file with the artwork below and four device estimates' +
        (customSize ? ' plus your ' + customSize.width + ' × ' + customSize.height + ' custom size' : '') +
        '. Open it offline in a browser or print the selected view.</p>' +
        '<div class="proof-art"><img alt="Artwork included in the review"></div>' +
        '<div class="proof-meta"><span>' +
        Math.round(root.width) +
        ' × ' +
        Math.round(root.height) +
        ' px · ' +
        mode +
        '</span><span>' +
        icon('file', 14) +
        ' HTML</span></div>' +
        '<label class="check"><input id="review-names" type="checkbox">Include screen and control names</label>' +
        '<small id="sharing-info" aria-live="polite"></small>' +
        (counts.skipped
          ? '<div class="hint warning">Layers skipped on export can still appear in the artwork.</div>'
          : '') +
        '<div class="row">' +
        button('cancel-review-file', 'Cancel', 'soft') +
        button('save-review-file', 'Save HTML') +
        '</div>',
    );
    $('.proof-art img').src = image;
    const names = $('#review-names');
    function explain() {
      $('#sharing-info').textContent =
        (names.checked
          ? 'Includes Studio names for the screen, visible controls and their parent layers. '
          : 'Controls use numbers. Layer names are omitted. ') +
        'Anyone with the file can see the artwork and its text.';
    }
    names.onchange = explain;
    explain();
    $('#cancel-review-file').onclick = close;
    $('#save-review-file').onclick = () => {
      if (state.root !== root || state.rev !== rev || picture !== $('#picture')) return stale();
      try {
        const html = reviewPage({
          root,
          counts,
          positionMode,
          applyAspectRatio,
          customSize,
          image,
          names: names.checked,
        });
        const save = () => download('FigRo screen review.html', html, 'text/html;charset=utf-8');
        save();
        show(
          'review-saved',
          'Screen review prepared',
          '<p>Open <b>FigRo screen review.html</b> in a browser. Choose a device to see the placement estimates. Use the browser’s Print command for a paper or PDF copy.</p>' +
            '<small>' +
            (names.checked ? 'Studio names included.' : 'Layer names omitted.') +
            ' Check the artwork before sharing.</small>' +
            button('again', 'Save again', 'soft') +
            button('done', 'Done'),
        );
        $('#again').onclick = save;
        $('#done').onclick = close;
      } catch {
        error('Could not save the review. Check downloads or refresh the frame preview and try again.');
      }
    };
  }
  return prepare;
}

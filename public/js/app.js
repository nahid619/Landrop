const mainView = document.getElementById('main');
const changeButton = document.getElementById('changeFolder');
let pollTimer;

async function startApp(state) {
  clearTimeout(pollTimer);
  try { state = state || await api('/api/state'); } catch (err) {
    mainView.hidden = true;
    const box = document.getElementById('chooser');
    box.hidden = false;
    box.replaceChildren(el('div', { class: 'card' }, el('h1', {}, 'No connection'), el('p', { role: 'alert' }, err.message), el('button', { type: 'button', class: 'btn btn-primary', onclick: () => startApp() }, 'Try again')));
    pollTimer = setTimeout(startApp, 5000);
    return;
  }
  const changed = App.share && App.share !== state.share;
  App.share = state.share;
  App.name = state.name || 'Files';
  App.isHost = state.isHost;
  changeButton.hidden = !state.isHost;

  if (state.isHost && (!state.ready || !state.chosen)) { mainView.hidden = true; Panel.close(); Chooser.open(state, () => startApp()); return; }
  if (!state.ready) { mainView.hidden = true; Panel.close(); Chooser.wait(); pollTimer = setTimeout(startApp, 3000); return; }

  Chooser.hide();
  mainView.hidden = false;
  if (changed) history.replaceState(null, '', '/');
  Browser.go(pathFromAddress(), false);
}

changeButton.addEventListener('click', async () => {
  try {
    const state = await api('/api/state');
    mainView.hidden = true;
    Panel.close();
    Chooser.open(state, (changed) => { if (changed) startApp(); else { mainView.hidden = false; Browser.load(true); } });
  } catch { startApp(); }
});

// Files that other devices added show up when you come back to the page.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !mainView.hidden) Browser.load(true); });
addEventListener('focus', () => { if (!mainView.hidden) Browser.load(true); });

startApp();

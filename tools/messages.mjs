/**
 * Puts a refusal and a long line of Hugo's up together, and tells what either of them lies on: the other one, whatever
 * is seen of `things` (a selector), or the point aimed at (`aim`, in the window).
 */
export const messagesOn = (page, things, aim) => page.evaluate(async ({ things, aim }) => {
  const { showSubtitle } = await import('/src/engine/voice.ts');
  window.__app.toast('Il manque 2 planches', 'error');
  showSubtitle('Midi. Mercredi. L’essai. Y a plus personne pour l’entendre, mais il est à l’heure.', 60);
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  // The words themselves, not the room kept round them.
  const words = document.createRange();
  words.selectNodeContents(document.querySelector('#subtitle'));
  const said = [['note', document.querySelector('.toast')], ['line', words]].map(([name, node]) => [name, node.getBoundingClientRect()]);
  const rest = [...document.querySelectorAll(things)]
    .filter(node => node.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    .map(node => [node.className || node.id, node.getBoundingClientRect()]);
  if (aim) rest.push(['aim', new DOMRect(aim[0] - 6, aim[1] - 6, 12, 12)]);
  const cross = (a, b) => a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1;
  return said.flatMap(([name, box], i) => [...said.slice(i + 1), ...rest].filter(([, other]) => cross(box, other)).map(([other]) => name + ' on ' + other));
}, { things, aim });

// Anonymous event counter. Stores the event name, channel, data version and phone or computer only: no IP, user agent,
// cookie or input value.
export const EVENTS = new Set(['visit', 'calc_done', 'mode_switch', 'card_open', 'card_generate', 'export_data', 'life_draw', 'pro_unlock', 'link_open',
  // The funnel after calc_done (counted once a page view, no input value): the three amounts typed; the result and two
  // zones seen with numbers of one's own; the card's picture saved; coming back on another day.
  'fill_core', 'result_seen', 'zone_faster', 'zone_risk', 'card_save', 'return_visit',
  // The same steps on example numbers: the phone's start button pressed with all untouched; a zone reached, or the card
  // opened, while an amount is still the example.
  'calc_example', 'zone_example', 'card_example']);

const CHANNEL = /^[a-z0-9_-]{1,24}$/;
const VERSION = /^\d{4}-\d{2}$/;
// Phone or computer, by the screen width the page lays itself out by; anything else is stored blank.
const DEVICES = new Set(['phone', 'computer']);

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = JSON.parse(await request.text());
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!body || !EVENTS.has(body.e)) return new Response(null, { status: 400 });
  const channel = CHANNEL.test(body.c) ? body.c : 'direct';
  const version = VERSION.test(body.v) ? body.v : '';
  const device = DEVICES.has(body.d) ? body.d : '';
  env.EVENTS?.writeDataPoint({ blobs: [body.e, channel, version, device], indexes: [body.e] });
  return new Response(null, { status: 204 });
}

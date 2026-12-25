// "Timers to start" in the scheduler (after "Post from the app later?"): one timer per post that waits in the app.
// Under 30 minutes away (`waitUntil`): the timer runs the queue at the post's minute.
// A post with a WhatsApp button that is further away has no `waitUntil`. The queue runs by itself only once an hour, which could
// miss the last 30 minutes, so its timer runs the queue 25 minutes before its time; that run gives it the timer above.
const EARLY = 25;
const at = j => {
  if (j.waitUntil) return j.waitUntil;
  const m = String(j.status || '').match(/^Waiting to post at (\d{4}-\d\d-\d\d \d\d:\d\d) from the app$/);
  const x = m ? DateTime.fromFormat(m[1], 'yyyy-MM-dd HH:mm', { zone: 'Africa/Cairo' }) : null;
  return x && x.isValid ? x.minus({ minutes: EARLY }).toISO() : '';
};
return $input.all().map(i => ({ json: { at: at(i.json), target: 'posters', id: i.json.row_number } })).filter(i => i.json.at);

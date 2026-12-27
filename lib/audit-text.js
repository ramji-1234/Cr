// The activity log is saved in English (app/api/**: audit(user, action, detail)). This shows a line's detail in the reader's
// language: the whole sentence if it is known, else piece by piece ("Priya: role Caller → Manager; team"). Names stay as they are.
export function auditText(t, detail) {
  if (!detail) return detail;
  const say = x => {
    const out = t.msg(x, 3);
    if (out !== x) return out;
    const big = x.charAt(0).toUpperCase() + x.slice(1), said = t.msg(big, 3);
    return said !== big ? said : x;
  };
  const added = /^(.+) \((\S+@\S+)\) as (\w+)$/.exec(detail);
  if (added) return t('{name} ({email}) as {role}', { name: added[1], email: added[2], role: say(added[3]) });
  const list = x => { const whole = say(x); return whole !== x ? whole : x.split(', ').map(say).join(', '); };
  const whole = say(detail);
  if (whole !== detail) return whole;
  return detail.split('; ').map(part => {
    const known = say(part), i = part.indexOf(': ');
    if (known !== part || i < 0) return known !== part ? known : list(part);
    return say(part.slice(0, i)) + ': ' + part.slice(i + 2).split(': ').map(list).join(': ');
  }).join('; ');
}

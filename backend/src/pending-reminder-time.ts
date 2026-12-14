/** Parse a future ISO instant. Date-only/local values are rejected to avoid timezone ambiguity. */
export function parseReminderTime(raw: unknown, nowMs = Date.now()): Date | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw new RangeError('invalid');
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(raw);
  if (!match) {
    throw new RangeError('invalid');
  }
  const [,year,month,day,hour,minute,second,,, offsetHour='0',offsetMinute='0'] = match;
  const y=Number(year),m=Number(month),d=Number(day),h=Number(hour),min=Number(minute),sec=Number(second),oh=Number(offsetHour),om=Number(offsetMinute);
  const maxDay=m>=1&&m<=12?new Date(Date.UTC(y,m,0)).getUTCDate():0;
  if(d<1||d>maxDay||h>23||min>59||sec>59||oh>14||om>59||(oh===14&&om!==0)) throw new RangeError('invalid');
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= nowMs) throw new RangeError('past');
  return date;
}

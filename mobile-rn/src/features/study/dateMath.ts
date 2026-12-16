// Calendar dates are date-only strings. Arithmetic must not use device UTC offsets.
function parse(day:string){
  const [year,month,date]=day.split("-").map(Number);
  return new Date(Date.UTC(year,month-1,date));
}
const iso=(value:Date)=>value.toISOString().slice(0,10);
export const formatStudyDate = (day: string) => parse(day).toLocaleDateString("vi-VN", {
  timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric",
});
export const addDays=(day:string,count:number)=>{const value=parse(day);value.setUTCDate(value.getUTCDate()+count);return iso(value);};
export const moveMonth=(day:string,count:number)=>{const value=parse(day);return iso(new Date(Date.UTC(value.getUTCFullYear(),value.getUTCMonth()+count,1)));};
export function calendarRange(day:string,mode:"week"|"month"){
  const value=parse(day);
  if(mode==="week"){
    const start=addDays(day,-((value.getUTCDay()+6)%7));
    return {start,end:addDays(start,6)};
  }
  return {start:iso(new Date(Date.UTC(value.getUTCFullYear(),value.getUTCMonth(),1))),end:iso(new Date(Date.UTC(value.getUTCFullYear(),value.getUTCMonth()+1,0)))};
}
export function deviceTimezone(){return Intl.DateTimeFormat().resolvedOptions().timeZone||"Asia/Ho_Chi_Minh";}

export function todayInZone(timeZone: string) {
  if (!timeZone) return null;
  try {
    const parts = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date());
    return ["year", "month", "day"].map(key => parts.find(part => part.type === key)?.value).join("-");
  } catch { return null; }
}

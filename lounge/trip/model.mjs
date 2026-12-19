import {estimateMinutes,connectionSpan} from './estimate.mjs';
export const DAY=86400000;
// Photos are either a small resized upload (data URL) or a Wikimedia Commons thumbnail. Nothing else is
// allowed, which also keeps the page's CSP (img-src) and any rendering of saved plans safe.
export const safeImageSrc=s=>typeof s==='string'&&s.length<=120000&&(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)||/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[\w%./()'-]+$/.test(s));
export const safeLink=s=>typeof s==='string'&&s.length<=500&&/^https:\/\/[^\s"'<>]+$/.test(s);
export const STEP=1/48;
export const snap=n=>Math.round(n*48)/48;
export const slots=n=>Math.round(n*48);
export const timeAt=(date,day)=>new Date(stamp(date)+slots(day)*1800000).toISOString().slice(0,16);
export const offsetAt=(date,value)=>(Date.parse(value+'Z')-stamp(date))/DAY;
const onGrid=n=>Number.isFinite(n)&&Math.abs(n*48-Math.round(n*48))<1e-7;
export const stamp=s=>Date.parse(s+'T00:00:00Z');
export const iso=t=>new Date(t).toISOString().slice(0,10);
export const addDays=(s,n)=>iso(stamp(s)+n*DAY);
export const diff=(a,b)=>Math.round((stamp(b)-stamp(a))/DAY);
export const count=s=>diff(s.start,s.end)+1;
export const overlap=(a,b)=>slots(a.start)<slots(b.start)+slots(b.days)&&slots(b.start)<slots(a.start)+slots(a.days);
export function descendants(items,id){const found=[];for(const item of items.filter(x=>x.parent===id)){found.push(item,...descendants(items,item.id))}return found}
export function validate(s){
 if(!s||s.version!==1||!/^\d{4}-\d{2}-\d{2}$/.test(s.start)||!/^\d{4}-\d{2}-\d{2}$/.test(s.end)||!Number.isFinite(count(s))||count(s)<1||count(s)>90)throw Error('Choose a trip between 1 and 90 days.');
 if(!Array.isArray(s.items)||s.items.length>180)throw Error('This prototype supports up to 180 cards.');
 const ids=new Set();
 for(const x of s.items){if(typeof x.id!=='string'||ids.has(x.id))throw Error('Invalid or duplicate card ID.');ids.add(x.id);if(!['country','city','activity','logistics'].includes(x.type)||typeof x.title!=='string'||x.title.length>120||!onGrid(x.start)||!onGrid(x.days)||x.start<0||x.days<STEP||slots(x.start)+slots(x.days)>(count(s)+30)*48||!Number.isFinite(x.width)||x.width<110||x.width>320)throw Error('Cards need 30-minute increments and may extend at most 30 days beyond the trip boundary.');}
 for(const x of s.items){
  if(x.image!==undefined&&(!x.image||typeof x.image!=='object'||!safeImageSrc(x.image.src)||(x.image.link!==undefined&&!safeLink(x.image.link))||(x.image.credit!==undefined&&(typeof x.image.credit!=='string'||x.image.credit.length>200))))throw Error('This photo is not allowed. Upload one or choose a suggested photo.');
  if(x.bookingUrl!==undefined&&!safeLink(x.bookingUrl))throw Error('Booking links must start with https://');
  if(x.price!==undefined&&(!Number.isFinite(x.price)||x.price<0||x.price>1e7))throw Error('Price must be a positive number.');
  if(x.guests!==undefined&&(!Number.isInteger(x.guests)||x.guests<1||x.guests>12))throw Error('Guests must be between 1 and 12.');
  for(const k of ['brand','roomType','confirmation','airlineName','flightNo','address','currency','depAirport','arrAirport'])if(x[k]!==undefined&&(typeof x[k]!=='string'||x[k].length>300))throw Error('A card detail is too long.');
  if(x.lane!==undefined&&!['country','city'].includes(x.lane))throw Error('Travel alignment must be country or city.');
  if(x.status!==undefined&&!['unset','confirmed'].includes(x.status))throw Error('A connection is either unset or confirmed.');
  if(x.mode!==undefined&&!['rail','flight'].includes(x.mode))throw Error('A connection goes by rail or by flight.');
  if(x.fare!==undefined&&(!x.fare||!/^[A-Z]{3}$/.test(x.fare.currency)||!Number.isFinite(x.fare.low)||!Number.isFinite(x.fare.high)||x.fare.low<0||x.fare.high<x.fare.low||x.fare.high>1e7))throw Error('A fare needs a currency and a price range.');
  if(x.trainNo!==undefined&&!/^[A-Z0-9]{1,8}$/.test(x.trainNo))throw Error('Train numbers look like G1234.');
  for(const k of ['carrier','depStation','arrStation','noLink'])if(x[k]!==undefined&&(typeof x[k]!=='string'||x[k].length>300))throw Error('A card detail is too long.');
  for(const k of ['option','estimate'])if(x[k]!==undefined&&(typeof x[k]!=='object'||x[k]===null||Array.isArray(x[k])||JSON.stringify(x[k]).length>2500))throw Error('A connection detail is invalid.');
  if(x.durationUnit!==undefined&&!['hour','day'].includes(x.durationUnit))throw Error('City duration unit must be hours or days.');
  if(x.flightNo!==undefined&&!/^(?=[A-Z0-9]?[A-Z])[A-Z0-9]{2}\d{1,4}[A-Z]?$/.test(x.flightNo))throw Error('Flight numbers look like SQ246.');
  for(const k of ['depAirport','arrAirport'])if(x[k]!==undefined&&!/^[A-Z]{3}$/.test(x[k]))throw Error('Airport codes have three letters, like BNE.');
  for(const k of ['depLocal','arrLocal'])if(x[k]!==undefined&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x[k]))throw Error('Flight times must be dates with a time.');
 }
 for(const x of s.items){const p=s.items.find(y=>y.id===x.parent);if(x.type==='country'&&x.parent)throw Error('Countries attach to the timeline.');if(x.type==='city'&&(!p||p.type!=='country'||x.country!==p.title))throw Error('Attach this city to its country first.');if(x.type==='activity'&&(!p||p.type!=='city'||(x.city&&x.city!==p.title)))throw Error('Attach this activity to its city first.');if(x.type==='logistics'&&p&&!['country','city'].includes(p.type))throw Error('Transport and stays attach to the timeline, a country or a city.');if(x.parent&&!p)throw Error('Parent card is missing.');if(p&&(slots(x.start)<slots(p.start)||slots(x.start)+slots(x.days)>slots(p.start)+slots(p.days)))throw Error('Keep attached cards inside their parent dates.');if(['country','city'].includes(x.type)&&s.items.some(y=>y.id!==x.id&&y.type===x.type&&y.parent===x.parent&&overlap(x,y)))throw Error('Country and city stays cannot overlap. Choose a free day.');}
 return s;
}
export const isTravel=x=>x.type==='logistics'&&['Flight','Railway','Transfer'].includes(x.kind);
const end=x=>slots(x.start)+slots(x.days);
const base=x=>x.baseStay||{start:x.start,days:x.days};

// Shared edges are rounded once so adjacent children never overlap after scaling.
function scaleChildren(items,owner,newStart,newDays){
 const oldStart=slots(owner.start),oldLength=slots(owner.days),newLength=slots(newDays),start=slots(newStart);
 const children=descendants(items,owner.id);
 const inside=new Set(children.map(c=>c.id));
 if(owner.type==='country')for(const t of items.filter(isTravel))if(inside.has(t.fromCityId)&&inside.has(t.toCityId))children.push(t);
 if(!children.length)return;
 if(oldLength===newLength){for(const c of children){c.start=(slots(c.start)+start-oldStart)/48;if(c.baseStay)c.baseStay.start=snap(c.baseStay.start+(start-oldStart)/48)}return;}
 const edges=[...new Set([0,oldLength,...children.flatMap(c=>[slots(c.start)-oldStart,end(c)-oldStart])])].sort((a,b)=>a-b);
 if(newLength<edges.length-1)throw Error('Not enough room: each attached interval needs at least 30 minutes.');
 const mapped=new Map();let previous=-1;
 edges.forEach((edge,i)=>{const at=Math.max(previous+1,Math.min(newLength-(edges.length-1-i),Math.round(edge/oldLength*newLength)));mapped.set(edge,at);previous=at});
 for(const c of children){const a=mapped.get(slots(c.start)-oldStart),b=mapped.get(end(c)-oldStart);c.start=(start+a)/48;c.days=(b-a)/48;if(c.baseStay){const bs=slots(c.baseStay.start)-oldStart,be=bs+slots(c.baseStay.days);const ns=start+Math.round(bs/oldLength*newLength),ne=start+Math.round(be/oldLength*newLength);c.baseStay={start:ns/48,days:(ne-ns)/48}}}
}

// Keep city stays magnetised. Growing a city pushes every later stay without
// changing its duration; shortening it lets the next stay expand upward into
// the released time. Descendants follow their city, and the country grows only
// when required so overflow remains visible rather than being silently squeezed.
function cascadeCityResize(items,city,newStart,newDays){
 const siblings=items.filter(x=>x.type==='city'&&x.parent===city.parent).sort((a,b)=>slots(a.start)-slots(b.start)),index=siblings.findIndex(x=>x.id===city.id);
 if(index<0)return;
 const following=siblings.slice(index+1),next=following[0],edge=slots(newStart)+slots(newDays);
 if(next&&edge>slots(next.start)){
  const delta=edge-slots(next.start),shifted=new Set(following.map(x=>x.id));
  for(const c of following){const at=(slots(c.start)+delta)/48;scaleChildren(items,c,at,c.days);c.start=at}
  for(const t of items.filter(isTravel))if(shifted.has(t.fromCityId)&&shifted.has(t.toCityId))t.start=(slots(t.start)+delta)/48;
 }else if(next&&edge<slots(next.start)){
  // A connection between the two stays travels with the shorter stay; the next stay then starts when it ends.
  const link=items.find(t=>t.status&&isTravel(t)&&t.fromCityId===city.id&&t.toCityId===next.id);
  if(link&&(link.status==='unset'||slots(link.start)<edge))link.start=edge/48;
  const at=link?end(link):edge,oldEnd=end(next);if(oldEnd-at<1)throw Error(`${next.title} needs at least 30 minutes.`);
  next.start=at/48;next.days=(oldEnd-at)/48;
  if(next.baseStay){next.baseStay.start=next.start;next.baseStay.days=next.days}
 }
 const country=items.find(x=>x.id===city.parent),lastEnd=Math.max(edge,...siblings.filter(x=>x.id!==city.id).map(end));
 if(country&&lastEnd>end(country))country.days=(lastEnd-slots(country.start))/48;
}

export function connectionAt(s,day,preferredId=null){
 const list=s.items.filter(x=>x.type==='city').sort((a,b)=>base(a).start-base(b).start);
 let index=preferredId?list.findIndex(x=>x.id===preferredId):-1;
 if(preferredId&&index===list.length-1)return null;
 if(index<0||index>=list.length-1){let distance=Infinity;for(let i=0;i<list.length-1;i++){const boundary=(base(list[i]).start+base(list[i]).days+base(list[i+1]).start)/2;const d=Math.abs(day-boundary);if(d<distance){distance=d;index=i}}}
 if(index<0||index>=list.length-1)return null;
 const from=list[index],to=list[index+1];return {fromCityId:from.id,toCityId:to.id,departure:from.title,arrival:to.title,boundary:(base(from).start+base(from).days+base(to).start)/2};
}

export function reconcileConnections(s,pull=false){
 const incoming=new Map(),outgoing=new Map();
 for(const t of s.items.filter(isTravel)){
  if(!t.fromCityId&&!t.toCityId)continue;
  const from=s.items.find(c=>c.id===t.fromCityId&&c.type==='city'),to=s.items.find(c=>c.id===t.toCityId&&c.type==='city');
  if(!from||!to||from===to)throw Error('Choose two different city stays for this connection.');
  if(base(from).start>=base(to).start)throw Error('Connect city stays in itinerary order.');
  const between=s.items.some(c=>c.type==='city'&&base(c).start>base(from).start&&base(c).start<base(to).start);
  if(between)throw Error('Connect neighbouring city stays, or remove the intervening stay first.');
  if(outgoing.has(from.id)||incoming.has(to.id))throw Error('These cities already have a travel connection. Edit the existing connection.');
  if(t.status){refreshConnection(t,from,to);t.departure=from.title;t.arrival=to.title;t.parent=null;continue}
  outgoing.set(from.id,t);incoming.set(to.id,t);t.departure=from.title;t.arrival=to.title;t.parent=null;
  for(const c of [from,to])c.baseStay ||= {start:c.start,days:c.days};
 }
 for(const c of s.items.filter(x=>x.type==='city')){
  if(!c.baseStay)continue;
  const inTrip=incoming.get(c.id),outTrip=outgoing.get(c.id),a=inTrip?end(inTrip):slots(c.baseStay.start),b=outTrip?slots(outTrip.start):slots(c.baseStay.start)+slots(c.baseStay.days);
  if(b-a<1)throw Error(`${c.title} needs at least 30 minutes after travel. Shorten or move the connection.`);
  if(a!==slots(c.start)||b!==end(c)){scaleChildren(s.items,c,a/48,(b-a)/48);c.start=a/48;c.days=(b-a)/48;}
  if(!inTrip&&!outTrip)delete c.baseStay;
 }
 settleConnections(s,pull);
 return s;
}

// Reorder sibling city stays as whole blocks. Durations, the gaps between
// itinerary positions and every attached child duration are preserved.
export function reorderCity(s,id,targetId){
 const next=structuredClone(s),city=next.items.find(x=>x.id===id&&x.type==='city'),target=next.items.find(x=>x.id===targetId&&x.type==='city');
 if(!city||!target||city.id===target.id||city.parent!==target.parent)throw Error('Drop this city onto another city in the same country.');
 const siblings=next.items.filter(x=>x.type==='city'&&x.parent===city.parent).sort((a,b)=>slots(a.start)-slots(b.start));
 const from=siblings.findIndex(x=>x.id===id),onto=siblings.findIndex(x=>x.id===targetId);
 if(from<0||onto<0)return next;
 // Connections belong to the boundary, not permanently to the city names.
 // When cities move, the same rail/flight remains in the same route position
 // and is relabelled to connect the new neighbours.
 const boundaries=siblings.slice(0,-1).map((item,index)=>{
  const following=siblings[index+1],travel=next.items.find(t=>isTravel(t)&&t.fromCityId===item.id&&t.toCityId===following.id);
  return travel?{travel,gap:0}:{travel:null,gap:Math.max(0,slots(following.start)-end(item))};
 });
 const [moving]=siblings.splice(from,1);
 let insertAt=siblings.findIndex(x=>x.id===targetId);
 if(from<onto)insertAt+=1;
 siblings.splice(insertAt,0,moving);
 let cursor=Math.min(...siblings.map(x=>slots(x.start)));
 for(let index=0;index<siblings.length;index++){
  const item=siblings[index],newStart=cursor/48;
  if(slots(item.start)!==cursor)scaleChildren(next.items,item,newStart,item.days);
  item.start=newStart;
  delete item.baseStay;
  cursor+=slots(item.days);
  const boundary=boundaries[index];
  if(boundary?.travel){
   const travel=boundary.travel,following=siblings[index+1];
   travel.start=cursor/48;travel.fromCityId=item.id;travel.toCityId=following.id;travel.departure=item.title;travel.arrival=following.title;travel.parent=null;
   cursor+=slots(travel.days);
  }else cursor+=boundary?.gap||0;
 }
 for(const travel of boundaries.map(x=>x.travel).filter(x=>x&&!x.status))for(const cityId of [travel.fromCityId,travel.toCityId]){const item=siblings.find(x=>x.id===cityId);item.baseStay={start:item.start,days:item.days}}
 return validate(reconcileConnections(next));
}

export function change(s,id,patch){
 const next=structuredClone(s),x=next.items.find(x=>x.id===id);if(!x)throw Error('Card not found.');
 const a=patch.start??x.start,d=patch.days??x.days;
 if(!onGrid(a)||!onGrid(d)||d<STEP)throw Error('Use 30-minute increments, with a minimum of 30 minutes.');
 if(x.type==='city'&&x.baseStay&&(patch.start!==undefined||patch.days!==undefined)){
  const incoming=next.items.find(t=>t.toCityId===id),outgoing=next.items.find(t=>t.fromCityId===id);
  if(incoming&&slots(a)!==slots(x.start))throw Error('Adjust the incoming travel end to move this city’s start.');
  if(outgoing&&slots(a)+slots(d)!==end(x))throw Error('Adjust the outgoing travel start to move this city’s end.');
  const originalEnd=snap(x.baseStay.start+x.baseStay.days);
  if(!incoming)x.baseStay.start=a;
  x.baseStay.days=snap((outgoing?originalEnd:a+d)-x.baseStay.start);
 }
 if(x.type==='city'&&!x.baseStay&&(slots(a)!==slots(x.start)||slots(d)!==slots(x.days)))cascadeCityResize(next.items,x,a,d);
 scaleChildren(next.items,x,a,d);
 if(x.type==='country'&&patch.width!==undefined)for(const c of descendants(next.items,id).filter(c=>c.type==='city'))c.width=Math.max(110,Math.min(320,Math.round(c.width*patch.width/x.width)));
 if(x.type==='city'&&patch.title!==undefined&&patch.title!==x.title)for(const child of descendants(next.items,id))if(child.type==='activity'&&child.city===x.title)child.city=patch.title;
 Object.assign(x,patch);return validate(reconcileConnections(next,patch.days!==undefined||!!(x.status&&isConnection(x))));
}
// A real connection added by hand replaces the placeholder for the same pair of stays.
function dropPlaceholders(next,item){if(item.fromCityId&&item.toCityId&&item.status!=='unset')next.items=next.items.filter(t=>t.id===item.id||!(isUnset(t)&&t.fromCityId===item.fromCityId&&t.toCityId===item.toCityId))}
export function insert(s,item){const next=structuredClone(s);dropPlaceholders(next,item);next.items.push(structuredClone(item));return validate(reconcileConnections(next))}
export function remove(s,id){
 const next=structuredClone(s),ids=new Set([id,...descendants(next.items,id).map(x=>x.id)]);
 // Removing a city also removes its connections; the surviving neighbour is restored.
 for(const t of next.items.filter(isTravel))if(ids.has(t.fromCityId)||ids.has(t.toCityId))ids.add(t.id);
 next.items=next.items.filter(x=>!ids.has(x.id));return validate(reconcileConnections(next));
}

// ---------------------------------------------------------------------------------------------
// Connection placeholders. Every pair of neighbouring city stays gets a dotted "unset" travel card in
// the time between them, sized by a distance estimate. Choosing a real train or flight resizes it to the
// true duration and the later stays move up or down to keep the stays themselves whole. Unlike the older
// hand-linked connections these do NOT carve time out of the stays (no baseStay), so stays stay editable.
export const isConnection=x=>isTravel(x)&&!!x.fromCityId&&!!x.toCityId;
export const isUnset=x=>isConnection(x)&&x.status==='unset';
const routeKey=(from,to)=>`${from.title}|${to.title}`;
function cityPair(s,t){return [s.items.find(c=>c.id===t.fromCityId&&c.type==='city'),s.items.find(c=>c.id===t.toCityId&&c.type==='city')]}
const CLEAR={flightNo:undefined,depAirport:undefined,arrAirport:undefined,depLocal:undefined,arrLocal:undefined,airlineName:undefined,trainNo:undefined,depStation:undefined,arrStation:undefined,carrier:undefined,fare:undefined,option:undefined};
const kindOf=mode=>mode==='flight'?'Flight':mode==='rail'?'Railway':'Transfer';

/** Properties of a connection that has no chosen service yet (title and sizing come from the cities). */
function placeholderFields(from,to,mode,minutes){
 return {kind:kindOf(mode),mode:mode||undefined,status:'unset',title:`${mode==='flight'?'Flight':mode==='rail'?'Rail':'Travel'} · ${from.title} → ${to.title}`,departure:from.title,arrival:to.title,estimate:{minutes,route:routeKey(from,to)},...CLEAR};
}

/** Create the missing placeholders (mutates and returns s). reconcileConnections then places them. */
export function ensureConnections(s){
 const cities=s.items.filter(x=>x.type==='city');
 for(const parent of new Set(cities.map(c=>c.parent))){
  const list=cities.filter(c=>c.parent===parent).sort((a,b)=>slots(a.start)-slots(b.start));
  for(let i=0;i<list.length-1&&s.items.length<170;i++){
   const from=list[i],to=list[i+1];
   if(from.noLink===to.id)continue;
   if(s.items.some(t=>isTravel(t)&&(t.fromCityId===from.id||t.toCityId===to.id)))continue;
   const minutes=estimateMinutes(from.title,to.title);
   s.items.push({id:`conn-${from.id}-${to.id}`,type:'logistics',width:190,parent:null,lane:'city',fromCityId:from.id,toCityId:to.id,start:end(from)/48,days:minutes/1440,...placeholderFields(from,to,null,minutes)});
  }
 }
 return s;
}
/** A copy of the plan with placeholders added and placed. Falls back to the input if that cannot be done. */
export function withConnections(s){try{return validate(reconcileConnections(ensureConnections(structuredClone(s))))}catch{return s}}

// A placeholder follows its cities; a confirmed service whose cities changed is no longer valid, so it
// goes back to a placeholder for the new route.
function refreshConnection(t,from,to){
 const route=routeKey(from,to),stale=t.status==='confirmed'&&t.option?.route&&t.option.route!==route,moved=t.status==='unset'&&t.estimate?.route!==route;
 if(!stale&&!moved)return;
 const minutes=estimateMinutes(from.title,to.title,t.mode);
 Object.assign(t,placeholderFields(from,to,t.mode,minutes),{days:minutes/1440});
}

// Keep each connection between its two stays: an unset one starts when the stay ends (a confirmed one may
// wait for its real departure), and the arrival stay and everything after it move so the stay starts when
// the connection ends. Only stays, their children and the connections between them move; other cards
// (flights home, bookings) keep their times.
function settleConnections(s,pull){
 const cities=s.items.filter(x=>x.type==='city');
 for(const parent of new Set(cities.map(c=>c.parent))){
  const list=cities.filter(c=>c.parent===parent).sort((a,b)=>slots(a.start)-slots(b.start));
  for(let i=0;i<list.length-1;i++){
   const from=list[i],to=list[i+1],t=s.items.find(x=>x.status&&isConnection(x)&&x.fromCityId===from.id&&x.toCityId===to.id);
   if(!t)continue;
   if(t.status==='unset'||slots(t.start)<end(from))t.start=end(from)/48;
   const delta=end(t)-slots(to.start);
   if(!delta||(delta<0&&!pull))continue;
   const moving=new Set();
   for(const c of list.slice(i+1)){moving.add(c.id);for(const d of descendants(s.items,c.id))moving.add(d.id)}
   for(const x of s.items)if(x.status&&isConnection(x)&&moving.has(x.fromCityId)&&moving.has(x.toCityId))moving.add(x.id);
   for(const x of s.items)if(moving.has(x.id))x.start=(slots(x.start)+delta)/48;
   const country=s.items.find(c=>c.id===parent&&c.type==='country');
   if(country){const last=Math.max(...s.items.filter(x=>moving.has(x.id)||x.parent===country.id).map(end));if(last>end(country))country.days=(last-slots(country.start))/48}
  }
 }
}

const conn=(s,id)=>{const t=s.items.find(x=>x.id===id);if(!t||!isConnection(t))throw Error('Choose a connection between two city stays.');return t};
/** Pick rail or flight for a placeholder: the slot is re-estimated for that mode. */
export function setConnectionMode(s,id,mode){
 const t=conn(s,id),[from,to]=cityPair(s,t);
 if(!['rail','flight'].includes(mode))throw Error('A connection goes by rail or by flight.');
 const minutes=estimateMinutes(from.title,to.title,mode);
 return change(s,id,{...placeholderFields(from,to,mode,minutes),days:minutes/1440});
}
/** Forget the chosen service and go back to a dotted placeholder. */
export function unsetConnection(s,id){
 const t=conn(s,id),[from,to]=cityPair(s,t),minutes=estimateMinutes(from.title,to.title,t.mode);
 return change(s,id,{...placeholderFields(from,to,t.mode,minutes),days:minutes/1440});
}
const cleanFare=p=>p&&Number.isFinite(p.low)&&Number.isFinite(p.high)&&/^[A-Z]{3}$/.test(p.currency)?{currency:p.currency,low:p.low,high:p.high}:undefined;
/**
 * Confirm a placeholder with a real service: {mode, number, departLocal, arriveLocal?, durationMin, carrier?,
 * fromCode?, toCode?, fromName?, toName?, price?, verified?, sourceUrl?}. The card spans the half-hours
 * covering the service, so it grows or shrinks to its true duration and the later stays move to match.
 */
export function confirmConnection(s,id,opt){
 const t=conn(s,id),[from,to]=cityPair(s,t),flight=opt.mode==='flight',span=connectionSpan(opt.departLocal,opt.durationMin);
 if(!span)throw Error('That option has no usable times.');
 const number=String(opt.number||'').toUpperCase().replace(/\s+/g,'');
 if(!number)throw Error(`Enter a ${flight?'flight':'train'} number.`);
 const fare=cleanFare(opt.price),arrive=opt.arriveLocal||new Date(Date.parse(opt.departLocal+':00Z')+opt.durationMin*60000).toISOString().slice(0,16);
 const first=(Date.parse(span.date+'Z')-stamp(s.start))/DAY*48,start=Math.max(Math.round(first),end(from)),days=Math.max(1,Math.round(first)+span.slots-start);
 const patch={...CLEAR,start:start/48,days:days/48,mode:flight?'flight':'rail',kind:kindOf(flight?'flight':'rail'),status:'confirmed',estimate:undefined,
  title:`${flight?'Flight':'Rail'} ${number} · ${from.title} → ${to.title}`,departure:from.title,arrival:to.title,carrier:opt.carrier||undefined,fare,
  option:{route:routeKey(from,to),mode:flight?'flight':'rail',number,departLocal:opt.departLocal,arriveLocal:arrive,durationMin:opt.durationMin,verified:!!opt.verified,...(safeLink(opt.sourceUrl)?{sourceUrl:opt.sourceUrl}:{})},
  ...(flight?{flightNo:number,airlineName:opt.carrier||undefined,depAirport:opt.fromCode||undefined,arrAirport:opt.toCode||undefined,depLocal:opt.departLocal,arrLocal:arrive}:{trainNo:number,depStation:opt.fromName||undefined,arrStation:opt.toName||undefined,depLocal:opt.departLocal,arrLocal:arrive})};
 return change(s,id,patch);
}

export function blank(){return {version:1,start:'2026-12-26',end:'2027-01-15',items:[]}}
export function starter(){const s=blank();s.items=[{id:'china',type:'country',title:'China',start:0,days:12,width:130,parent:null},{id:'japan',type:'country',title:'Japan',start:12,days:7,width:130,parent:null}];for(const [id,title,parent,start,days]of[['chengdu','Chengdu','china',0,4],['xian','Xi’an','china',4,3],['xiapu','Xiapu','china',7,4],['fuzhou','Fuzhou','china',11,1],['kyoto','Kyoto','japan',12,3],['tokyo','Tokyo','japan',15,4]])s.items.push({id,type:'city',title,parent,start,days,width:160,country:parent==='china'?'China':'Japan'});s.items.push({id:'homeflight',type:'logistics',title:'Flight home · SQ / CZ',start:19,days:1,width:190,parent:null,kind:'Flight',departure:'Tokyo',arrival:'Brisbane',notes:'Tokyo → Brisbane via Singapore or Guangzhou. Exact flights not selected.'});return validate(s)}

// The live page starts with the confirmed China-only holiday. Optional cities live in
// the notes instead of being forced into an already full 16-night itinerary.
export function chinaStarter(){
 const s={version:1,start:'2026-12-28',end:'2027-01-14',items:[]};
 s.items.push({id:'china',type:'country',title:'China',start:39/48,days:771/48,width:130,parent:null,notes:'Relaxed core route. Changsha can replace Chongqing or Xi’an; add Harbin only if energy, winter weather and travel time allow.'});
 for(const [id,title,start,days]of[
  ['shanghai','Shanghai',39/48,105/48],
  ['suzhou','Suzhou',3,72/48],
  ['xiapu','Xiapu',4.5,3],
  ['chongqing','Chongqing',7.5,2.5],
  ['xian','Xi’an',10,2.5],
  ['beijing','Beijing',12.5,3],
  ['shanghai-return','Shanghai',15.5,66/48],
 ])s.items.push({id,type:'city',title,parent:'china',start,days,width:160,country:'China'});
 s.items.push(
  {id:'mu716',type:'logistics',kind:'Flight',title:'MU716 · Brisbane → Shanghai',start:22/48,days:21/48,width:190,parent:null,lane:'country',departure:'Brisbane',arrival:'Shanghai',flightNo:'MU716',airlineName:'China Eastern Airlines',depAirport:'BNE',arrAirport:'PVG',notes:'Confirmed flight date: 28 Dec 2026. Add the exact local departure and arrival times after checking the booking.'},
  {id:'mu715',type:'logistics',kind:'Flight',title:'MU715 · Shanghai → Brisbane',start:16+42/48,days:20/48,width:190,parent:null,lane:'country',departure:'Shanghai',arrival:'Brisbane',flightNo:'MU715',airlineName:'China Eastern Airlines',depAirport:'PVG',arrAirport:'BNE',notes:'Confirmed flight date: 13 Jan 2027; arrival is on 14 Jan. Add the exact local times after checking the booking.'},
 );
 return validate(s);
}

// Content columns: country, city, activity, hotel. Outside all country stays,
// international travel can align with the country column; otherwise use city left.
export function travelLeft(s,travel,countryX=112,cityX=266){if(travel.lane==='country')return countryX;if(travel.lane==='city')return cityX;return s.items.some(x=>x.type==='country'&&overlap(x,travel))?cityX:countryX;}

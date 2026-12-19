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
  const oldEnd=end(next);if(oldEnd-edge<1)throw Error(`${next.title} needs at least 30 minutes.`);
  next.start=edge/48;next.days=(oldEnd-edge)/48;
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

export function reconcileConnections(s){
 const incoming=new Map(),outgoing=new Map();
 for(const t of s.items.filter(isTravel)){
  if(!t.fromCityId&&!t.toCityId)continue;
  const from=s.items.find(c=>c.id===t.fromCityId&&c.type==='city'),to=s.items.find(c=>c.id===t.toCityId&&c.type==='city');
  if(!from||!to||from===to)throw Error('Choose two different city stays for this connection.');
  if(base(from).start>=base(to).start)throw Error('Connect city stays in itinerary order.');
  const between=s.items.some(c=>c.type==='city'&&base(c).start>base(from).start&&base(c).start<base(to).start);
  if(between)throw Error('Connect neighbouring city stays, or remove the intervening stay first.');
  if(outgoing.has(from.id)||incoming.has(to.id))throw Error('These cities already have a travel connection. Edit the existing connection.');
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
 for(const travel of boundaries.map(x=>x.travel).filter(Boolean))for(const cityId of [travel.fromCityId,travel.toCityId]){const item=siblings.find(x=>x.id===cityId);item.baseStay={start:item.start,days:item.days}}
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
 Object.assign(x,patch);return validate(reconcileConnections(next));
}
export function insert(s,item){const next=structuredClone(s);next.items.push(structuredClone(item));return validate(reconcileConnections(next))}
export function remove(s,id){
 const next=structuredClone(s),ids=new Set([id,...descendants(next.items,id).map(x=>x.id)]);
 // Removing a city also removes its connections; the surviving neighbour is restored.
 for(const t of next.items.filter(isTravel))if(ids.has(t.fromCityId)||ids.has(t.toCityId))ids.add(t.id);
 next.items=next.items.filter(x=>!ids.has(x.id));return validate(reconcileConnections(next));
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

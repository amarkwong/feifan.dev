// Picker for a connection placeholder: choose rail or flight, find real services, confirm one.
import {$,esc} from './util.mjs';
import {S,commit,notify} from './store.mjs';
import {setConnectionMode,confirmConnection,unsetConnection,timeAt,isConnection} from './model.mjs';
import {findCity} from './cities.mjs';
import {hhmm,minutesText} from './flight.mjs';

const cityName=title=>findCity(title)?.name||title;
const price=p=>p?`~${esc(p.currency)} ${esc(p.low)}${p.high>p.low?`–${esc(p.high)}`:''}`:'price not found';

/** Ask the Worker (which holds the key). Never throws; returns {options,sources} or {error}. */
export async function lookupConnections(from,to,date,mode){
 try{
  const q=new URLSearchParams({from:cityName(from),to:cityName(to),date,mode});
  const res=await fetch(`/api/trip/connections?${q}`,{credentials:'same-origin',cache:'no-store'});
  let data={};try{data=await res.json()}catch{}
  if(res.status===404)return {error:'Suggestions are not switched on yet. Use “Enter by hand” for now.'};
  if(!res.ok)return {error:data.error||'Suggestions are not available here. Enter the details by hand.'};
  return Array.isArray(data.options)?data:{error:'Suggestions are not available here. Enter the details by hand.'};
 }catch{return {error:'Could not reach the suggestion service. Enter the details by hand.'}}
}

export function connectionPicker(x){
 if(!isConnection(x))return '';
 if(x.status==='confirmed'||(x.status===undefined&&(x.flightNo||x.trainNo))){
  const flight=x.mode==='flight'||x.kind==='Flight',n=x.flightNo||x.trainNo||'';
  return `<section class="connection-picker is-confirmed" id="connection-picker"><h4>${flight?'✈':'🚆'} ${esc(n)} confirmed</h4><p class="picker-note">${esc(hhmm(x.depLocal))} → ${esc(hhmm(x.arrLocal))} · ${price(x.fare)}${x.option?.verified?' · schedule verified':' · check the schedule before you book'}</p><div class="picker-row"><button type="button" id="picker-reset">Reset to placeholder</button>${x.option?.sourceUrl?`<a href="${esc(x.option.sourceUrl)}" target="_blank" rel="noopener">Source ↗</a>`:''}</div></section>`;
 }
 const date=timeAt(S.state.start,x.start).slice(0,10),pressed=m=>x.mode===m?'true':'false';
 return `<section class="connection-picker" id="connection-picker"><h4>Choose how to travel</h4><p class="picker-note">This dotted slot is a rough estimate from the distance. Picking a real train or flight resizes it to the true duration; the two stays give or take the difference.</p>
 <div class="mode-pills" role="group" aria-label="Travel mode"><button type="button" data-mode="rail" aria-pressed="${pressed('rail')}">🚆 Rail</button><button type="button" data-mode="flight" aria-pressed="${pressed('flight')}">✈ Flight</button></div>
 <div class="picker-row"><label>DAY<input type="date" id="picker-date" value="${esc(date)}" min="${esc(S.state.start)}" max="${esc(S.state.end)}"></label><button type="button" id="picker-find">Find options</button><button type="button" id="picker-manual-toggle">Enter by hand</button></div>
 <div id="picker-results" class="picker-results" aria-live="polite"></div>
 <div id="picker-manual" hidden><div class="picker-row"><label>${x.mode==='flight'?'FLIGHT':'TRAIN'} NUMBER<input id="manual-number" maxlength="8" autocomplete="off" spellcheck="false" placeholder="${x.mode==='flight'?'MU5301':'G1234'}"></label><label>DEPARTS<input id="manual-dep" type="datetime-local" step="900" value="${esc(timeAt(S.state.start,x.start))}"></label><label>ARRIVES<input id="manual-arr" type="datetime-local" step="900" value="${esc(timeAt(S.state.start,x.start+x.days))}"></label></div><div class="picker-row"><label>PRICE FROM (CNY)<input id="manual-low" type="number" min="0" max="100000" step="1"></label><label>PRICE TO (CNY)<input id="manual-high" type="number" min="0" max="100000" step="1"></label><button type="button" id="manual-confirm">Confirm</button></div></div>
 <p class="picker-error" id="picker-error" role="alert" hidden></p></section>`;
}

export function wireConnectionPicker(x){
 const root=$('#connection-picker');if(!root)return;
 const error=message=>{const el=$('#picker-error');if(!el)return notify(message);el.textContent=message;el.hidden=!message};
 const done=(next,message)=>{if(commit(next,message))$('#detail-dialog')?.close()};
 const attempt=(fn,message)=>{try{done(fn(),message)}catch(e){error(e.message)}};
 $('#picker-reset')?.addEventListener('click',()=>attempt(()=>unsetConnection(S.state,x.id),'Connection reset to a placeholder.'));
 for(const button of root.querySelectorAll('[data-mode]'))button.onclick=()=>{try{const next=setConnectionMode(S.state,x.id,button.dataset.mode);commit(next)}catch(e){error(e.message)}};
 const [from,to]=[S.state.items.find(c=>c.id===x.fromCityId),S.state.items.find(c=>c.id===x.toCityId)];
 $('#picker-manual-toggle')?.addEventListener('click',()=>{const m=$('#picker-manual');m.hidden=!m.hidden});
 $('#manual-confirm')?.addEventListener('click',()=>{
  if(!x.mode)return error('Choose rail or flight first.');
  const dep=$('#manual-dep').value,arr=$('#manual-arr').value,minutes=Math.round((Date.parse(arr+'Z')-Date.parse(dep+'Z'))/60000),low=$('#manual-low').value,high=$('#manual-high').value;
  if(!dep||!arr||!(minutes>0))return error('Arrival must be after departure.');
  attempt(()=>confirmConnection(S.state,x.id,{mode:x.mode,number:$('#manual-number').value,departLocal:dep.slice(0,16),arriveLocal:arr.slice(0,16),durationMin:minutes,price:low!==''&&high!==''?{currency:'CNY',low:Number(low),high:Math.max(Number(low),Number(high))}:undefined}),'Connection confirmed.');
 });
 $('#picker-find')?.addEventListener('click',async()=>{
  if(!x.mode)return error('Choose rail or flight first.');
  error('');const out=$('#picker-results'),date=$('#picker-date').value;
  if(!date)return error('Choose a day.');
  out.innerHTML='<p class="picker-note">Looking up real services…</p>';
  const data=await lookupConnections(from.title,to.title,date,x.mode);
  if(data.error){out.innerHTML='';return error(data.error)}
  if(!data.options.length){out.innerHTML='';return error('No services found for that day. Try another day or enter it by hand.')}
  out.innerHTML=data.options.map((o,i)=>`<article class="picker-option"><div><b>${esc(o.number)}</b>${o.carrier?` · ${esc(o.carrier)}`:''}<span class="tag${o.verified?'':' warn'}">${o.verified?'verified':'unverified'}</span><br><small>${esc(o.fromName||from.title)} ${esc(hhmm(o.departLocal))} → ${esc(o.toName||to.title)} ${esc(hhmm(o.arriveLocal))} · ${esc(minutesText(o.durationMin))} · ${price(o.price)}</small></div><button type="button" data-pick="${i}">Select</button></article>`).join('')+`<p class="picker-note">Prices are estimates from web sources, not quotes. ${data.sources?.length?`Sources: ${data.sources.map(s=>`<a href="${esc(s)}" target="_blank" rel="noopener">${esc(new URL(s).hostname)}</a>`).join(', ')}. `:''}Check the schedule and fare on 12306 or the airline before you book.</p>`;
  out.querySelectorAll('[data-pick]').forEach(button=>button.onclick=()=>{const o=data.options[Number(button.dataset.pick)];attempt(()=>confirmConnection(S.state,x.id,{...o,mode:x.mode}),`${o.number} confirmed. The slot now fits its real duration.`)});
 });
}

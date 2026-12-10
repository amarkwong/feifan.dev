import {$,esc,placeName} from './util.mjs';
import {S,get} from './store.mjs';
import {add} from './actions.mjs';
import {cities} from './data.mjs';
import {citySuggestions} from './cities.mjs';

const parentOptions=type=>{
 const wanted=type==='city'?'country':'city';
 return S.state.items.filter(x=>x.type===wanted).sort((a,b)=>a.start-b.start).map(x=>`<option value="${esc(x.id)}">${esc(placeName(x.title))}</option>`).join('');
};
function parentField(type){const label=type==='city'?'COUNTRY':'CITY',options=parentOptions(type);return `<label class="dialog-field">${label}<select name="parent" required><option value="">Choose ${label.toLowerCase()}…</option>${options}</select></label>${options?'':`<p class="add-warning">Add a ${label.toLowerCase()} first.</p>`}`}
function fields(type){
 if(type==='country')return `<label class="dialog-field">COUNTRY<select name="title" required><option value="China">China · 中国</option><option value="Japan">Japan · 日本</option></select></label>`;
 if(type==='city')return `${parentField(type)}<label class="dialog-field">CITY NAME<input name="title" list="add-cities" maxlength="120" placeholder="English or local name" required></label><datalist id="add-cities">${citySuggestions.map(c=>`<option value="${esc(c.value)}" label="${esc(c.label)}"></option>`).join('')}</datalist>`;
 if(type==='flight')return `<p class="type-note">Flights start in column one. Double-click the new card to add its flight number, route, times and change alignment.</p><label class="dialog-field">CARD NAME<input name="title" value="New flight" maxlength="120" required></label>`;
 if(type==='rail')return `<p class="type-note">Rail starts in column two and connects the selected city to the next city stay. Fine-tune both ends in the card details.</p><label class="dialog-field">CARD NAME<input name="title" value="New rail journey" maxlength="120" required></label>`;
 if(type==='stay')return `${parentField(type)}<label class="dialog-field">PROPERTY NAME<input name="title" value="New stay" maxlength="120" required></label>`;
 if(type==='activity')return `${parentField(type)}<label class="dialog-field">ACTIVITY NAME<input name="title" value="New activity" maxlength="120" required></label>`;
 return '<p class="type-prompt">Choose a type to see the right options. Nothing is added until you confirm.</p>';
}
export function initAddCard(){
 const dialog=$('#add-dialog'),form=$('#add-form'),type=$('#add-type'),out=$('#add-fields'),submit=$('#add-submit');
 const reset=()=>{form.reset();out.innerHTML=fields('');submit.disabled=true};
 $('#add-card').onclick=()=>{reset();dialog.showModal()};
 $('#close-add').onclick=$('#add-cancel').onclick=()=>{dialog.close();reset()};
 type.onchange=()=>{out.innerHTML=fields(type.value);submit.disabled=!type.value};
 form.onsubmit=e=>{e.preventDefault();const f=new FormData(form),kind=f.get('type'),parentId=f.get('parent'),parent=S.state.items.find(x=>x.id===parentId),title=String(f.get('title')||'').trim();if(!kind||!title)return;
  const before=new Set(S.state.items.map(x=>x.id));S.selected=parent?.id||null;
  const entry=kind==='country'?{key:title,type:'country',title,days:3}:kind==='city'?{key:title,type:'city',title,country:parent.title,days:2}:kind==='activity'?{key:title,type:'activity',title,city:parent.title,days:2/24,detail:''}:kind==='stay'?{key:'new-stay',type:'logistics',kind:'Hotel',title,days:1,detail:''}:kind==='rail'?{key:'new-rail',type:'logistics',kind:'Railway',title,days:2/24,lane:'city',detail:''}:{key:'new-flight',type:'logistics',kind:'Flight',title,days:4/24,lane:'country',detail:''};
  add(entry);dialog.close();reset();const created=get();if(created&&!before.has(created.id))$('#detail-dialog').showModal();
 };
}

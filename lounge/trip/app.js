import {$,isTravel,icon,duration} from './util.mjs';
import {S,KEY,hooks,ask,notify,commit,get,select,undo,when} from './store.mjs';
import {STEP,validate,change,chinaStarter,withConnections} from './model.mjs';
import {layout,renderBoard} from './board.mjs';
import {renderInspector,deleteSelected} from './inspector.mjs';
import {inferRoute} from './actions.mjs';
import {activateDrag,previewDrop,cancel} from './drag.mjs?v=city-reorder-2';
import {initSync} from './sync.mjs';
import {hydrateHotelLogos} from './hotels.mjs';
import {initAddCard} from './addcard.mjs';
try{const raw=localStorage.getItem(KEY);if(raw)S.state=validate(JSON.parse(raw))}catch{S.saveError=true}
S.state=withConnections(S.state);
for(const x of S.state.items.filter(isTravel)){const route=inferRoute(x.start,x.days);x.departure ||= route.departure;x.arrival ||= route.arrival;x.parent=null;}
function render(){if(!get())S.selected=null;$('#start').value=S.state.start;$('#end').value=S.state.end;$('#undo').disabled=!S.history.length;renderBoard();hydrateHotelLogos($('#cards'));renderInspector()}
hooks.render=render;
$('.board').addEventListener('pointerdown',e=>{if(e.button!==0||S.drag||!S.selected||e.target.closest('.card,button,a,input,textarea,select'))return;select(null,false)});
const cardTooltip=document.createElement('div');cardTooltip.id='card-tooltip';cardTooltip.className='card-tooltip';cardTooltip.hidden=true;cardTooltip.setAttribute('role','tooltip');cardTooltip.innerHTML='<b></b><span></span><small>Double-click to edit</small>';document.body.append(cardTooltip);let tooltipId=null,tooltipTimer;
function hideTooltip(){clearTimeout(tooltipTimer);cardTooltip.hidden=true;tooltipId=null}
function queueTooltipHide(){clearTimeout(tooltipTimer);tooltipTimer=setTimeout(hideTooltip,120)}
function showTooltip(el){const x=get(el.dataset.id);if(!x)return;clearTimeout(tooltipTimer);tooltipId=x.id;cardTooltip.querySelector('b').textContent=`${icon(x)} ${isTravel(x)?`${x.departure||'Departure'} → ${x.arrival||'Arrival'}`:x.title}`;cardTooltip.querySelector('span').textContent=`${when(x.start)} · ${duration(x.days)}${x.flightNo?` · ${x.flightNo}`:''}`;cardTooltip.hidden=false;const r=el.getBoundingClientRect(),gap=10,w=cardTooltip.offsetWidth,h=cardTooltip.offsetHeight;let left=r.right+gap;if(left+w>innerWidth-10)left=Math.max(10,r.left-w-gap);cardTooltip.style.left=`${left}px`;cardTooltip.style.top=`${Math.max(10,Math.min(innerHeight-h-10,r.top+(r.height-h)/2))}px`}
function openDetails(el){hideTooltip();select(el.dataset.id,false);if(!$('#detail-dialog').open)$('#detail-dialog').showModal()}
$('#cards').addEventListener('pointerdown',e=>{const el=e.target.closest('.card');if(!el)return;activateDrag(e,e.target.dataset.resize||'move',get(el.dataset.id))});
// Drag selection redraws a card after the first click, so catch the second
// mousedown as well as the conventional dblclick event.
$('#cards').addEventListener('mousedown',e=>{const el=e.target.closest('.card');if(el&&e.detail===2){e.preventDefault();openDetails(el)}});
$('#cards').addEventListener('dblclick',e=>{const el=e.target.closest('.card');if(!el)return;e.preventDefault();openDetails(el)});
$('#cards').addEventListener('mouseover',e=>{const el=e.target.closest('.card');if(el&&!el.contains(e.relatedTarget))showTooltip(el)});$('#cards').addEventListener('mouseout',e=>{const el=e.target.closest('.card');if(el&&!el.contains(e.relatedTarget)&&!cardTooltip.contains(e.relatedTarget))queueTooltipHide()});$('#cards').addEventListener('focusin',e=>{const el=e.target.closest('.card');if(el)showTooltip(el)});$('#cards').addEventListener('focusout',e=>{if(!cardTooltip.contains(e.relatedTarget))queueTooltipHide()});cardTooltip.onmouseenter=()=>clearTimeout(tooltipTimer);cardTooltip.onmouseleave=queueTooltipHide;cardTooltip.ondblclick=e=>{e.preventDefault();const el=tooltipId&&document.querySelector(`[data-id="${CSS.escape(tooltipId)}"]`);if(el)openDetails(el)};
$('#cards').addEventListener('keydown',e=>{const el=e.target.closest('.card');if(!el)return;const x=get(el.dataset.id);if(['Enter',' '].includes(e.key)){e.preventDefault();select(x.id)}else if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const delta=(e.key==='ArrowUp'?-1:1)*STEP;try{S.selected=x.id;commit(change(S.state,x.id,e.shiftKey?{days:x.days+delta}:{start:x.start+delta}));document.querySelector(`[data-id="${x.id}"]`)?.focus()}catch(err){notify(err.message)}}});document.addEventListener('keydown',e=>{if(e.key==='Escape')cancel();if((e.key==='Delete'||e.key==='Backspace')&&!e.target.closest('input,textarea,select,[contenteditable]')&&!document.querySelector('dialog[open]')&&S.selected){e.preventDefault();deleteSelected()}if((e.ctrlKey||e.metaKey)&&e.key==='z'&&!e.target.closest('input,textarea')&&!document.querySelector('dialog[open]')){e.preventDefault();undo()}});
$('#viewport').addEventListener('scroll',()=>{hideTooltip();layout();if(S.drag)previewDrop()},{passive:true});
function setZoom(value){const oldScale=S.scale,anchor=$('#viewport').scrollTop/oldScale;S.zoom=value;$('#zoom').value=value;renderBoard();hydrateHotelLogos($('#cards'));$('#viewport').scrollTop=anchor*S.scale}
$('#zoom').oninput=e=>setZoom(Number(e.target.value));$('#fit').onclick=()=>{setZoom(0);$('#viewport').scrollTop=0;$('#viewport').scrollLeft=0};$('#detail').onclick=()=>{setZoom(100);if(get())$('#viewport').scrollTop=get().start*S.scale};
$('#hours').onclick=()=>{setZoom(200);if(get())$('#viewport').scrollTop=get().start*S.scale};
$('#undo').onclick=undo;
$('#dates').onsubmit=e=>{e.preventDefault();const start=$('#start').value,end=$('#end').value;const next=structuredClone(S.state);next.start=start;next.end=end;if(!commit(next,'Trip dates updated. Cards keep their relative days.')){$('#start').value=S.state.start;$('#end').value=S.state.end}};
$('#new').onclick=()=>ask('Clear all cards? You can undo this.',()=>{const next={...S.state,items:[]};S.selected=null;S.tab='country';commit(next,'A clean canvas. Start with a country.')});$('#starter').onclick=()=>ask('Replace this plan with the China-only suggested route? You can undo this.',()=>{S.selected=null;S.tab='country';commit(chinaStarter(),'China route loaded. Changsha and Harbin remain optional; no activities or bookings are committed.')});$('#confirm-cancel').onclick=()=>$('#confirm-dialog').close();$('#confirm-yes').onclick=()=>{const action=S.confirmAction;$('#confirm-dialog').close();S.confirmAction=null;action?.()};
$('#export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({...S.state,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='homeward-itinerary.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};$('#help').onclick=()=>$('#help-dialog').showModal();$('#close-help').onclick=$('#close-help-bottom').onclick=()=>$('#help-dialog').close();let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{renderBoard();hydrateHotelLogos($('#cards'))},100)});render();if(S.saveError)notify('Saved plan could not be read. Showing a fresh suggested route; changes save locally.');
$('#close-detail').onclick=()=>$('#detail-dialog').close();initAddCard();initSync();

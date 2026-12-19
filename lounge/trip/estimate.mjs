// Rough travel-time estimates between two cities, used to size a connection placeholder before
// anyone has picked a real train or flight. These are planning guesses from straight-line
// distance, not timetables: the real duration replaces them once a service is chosen.
import {findCity} from './cities.mjs';

// [latitude, longitude] for the catalogue cities (English names as in cities.mjs).
const coords={
 Beijing:[39.90,116.40],Shanghai:[31.23,121.47],Guangzhou:[23.13,113.26],Shenzhen:[22.54,114.06],Chengdu:[30.57,104.07],'Xi’an':[34.34,108.94],Chongqing:[29.56,106.55],Hangzhou:[30.27,120.15],Suzhou:[31.30,120.59],Nanjing:[32.06,118.80],
 Wuhan:[30.59,114.31],Changsha:[28.23,112.94],Guilin:[25.27,110.29],Kunming:[25.04,102.71],Dali:[25.61,100.27],Lijiang:[26.87,100.23],Xiamen:[24.48,118.09],Fuzhou:[26.07,119.30],Xiapu:[26.88,120.00],Quanzhou:[24.87,118.68],
 Sanya:[18.25,109.51],Haikou:[20.04,110.20],Qingdao:[36.07,120.38],Jinan:[36.65,117.00],Tianjin:[39.34,117.36],Harbin:[45.80,126.53],Shenyang:[41.80,123.43],Dalian:[38.91,121.61],Luoyang:[34.62,112.45],Zhengzhou:[34.75,113.63],
 Kaifeng:[34.80,114.31],Datong:[40.08,113.30],Taiyuan:[37.87,112.55],Pingyao:[37.20,112.18],Zhangjiajie:[29.12,110.48],Huangshan:[29.71,118.34],Hefei:[31.82,117.23],Wuyuan:[29.25,117.86],Nanchang:[28.68,115.86],Lhasa:[29.65,91.17],
 'Ürümqi':[43.83,87.62],Kashgar:[39.47,75.99],Dunhuang:[40.14,94.66],Lanzhou:[36.06,103.83],Xining:[36.62,101.78],Yinchuan:[38.49,106.23],Hohhot:[40.84,111.75],Ningbo:[29.87,121.54],Wuxi:[31.49,120.31],Zhuhai:[22.27,113.58],
 Macau:[22.20,113.54],'Hong Kong':[22.32,114.17],
 Tokyo:[35.68,139.69],Kyoto:[35.01,135.77],Osaka:[34.69,135.50],Nara:[34.69,135.80],Hiroshima:[34.39,132.46],Fukuoka:[33.59,130.40],Sapporo:[43.06,141.35],
};

const rad=d=>d*Math.PI/180;
/** Straight-line kilometres between two catalogue cities, or null when either is unknown. */
export function distanceKm(from,to){
 const a=coords[findCity(from)?.name],b=coords[findCity(to)?.name];
 if(!a||!b)return null;
 const dLat=rad(b[0]-a[0]),dLon=rad(b[1]-a[1]),h=Math.sin(dLat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dLon/2)**2;
 return 2*6371*Math.asin(Math.sqrt(h));
}

const roundUp=m=>Math.ceil(m/30)*30;
const clamp=(m,lo,hi)=>Math.min(hi,Math.max(lo,m));
/**
 * Door-to-door minutes for the placeholder. Rail ≈ 230 km/h average over a route 15% longer than the
 * straight line, plus 45 minutes of station time. Flight ≈ 750 km/h over the straight line plus 45 minutes
 * of taxi/climb and 2.5 hours of airport time. Unknown cities fall back to a half-day journey.
 * mode 'rail' | 'flight' | anything else (the quicker of the two).
 */
export function estimateMinutes(from,to,mode){
 const km=distanceKm(from,to);
 if(km===null)return 6*60;
 const rail=45+km*1.15/230*60,flight=45+150+km/750*60;
 const minutes=mode==='rail'?rail:mode==='flight'?flight:Math.min(rail,flight);
 return clamp(roundUp(minutes),90,24*60);
}

/** The half-hour window covering a real service: floor the departure, ceil the arrival. */
export function connectionSpan(departLocal,durationMin){
 if(!Number.isFinite(durationMin)||durationMin<1||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(departLocal||''))return null;
 const H=1800000,start=Date.parse(departLocal+':00Z'),first=Math.floor(start/H)*H,last=Math.ceil((start+durationMin*60000)/H)*H;
 return {date:new Date(first).toISOString().slice(0,16),slots:(last-first)/H};
}

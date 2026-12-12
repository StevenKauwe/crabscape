const paths={
  crown:'M2 8l6 5 4-10 4 10 6-5-3 10H5L2 8zm4 13h12 M12 15v-2M3 5v.4m18-.4v.4',
  arm:'M12 2 3 5v6c0 4 3 8 9 11 6-3 9-7 9-11V5L12 2zm0 4v12m-5-9h10 M8 4 5 1m11 3 3-3',
  war:'M3 20h18M5 19v-7h4v7m6 0v-7h4v7M9 13V7l3-5 3 5v6M3 8h3l1 2 1-2h1m6 0h1l1 2 1-2h3M4 9v3h4m12-3v3h-4m-5 6v-2q1-2 2 0v2 M11 9h2',
  spell:'M12 7Q8 4 2 5v14q6-1 10 2 4-3 10-2V5q-6-1-10 2v14M5 9l4 1m-4 3 4 1m10-5-4 1m4 3-4 1M12 1v2',
  boss:'M5 10 2 3l6 3 4-5 4 5 6-3-3 7H5Zm1 1c-5 5 1 7 3 7v3h6v-3c3 0 7-4 3-7 M8 14l2 1m6-1-2 1 M12 19v2',
  file:'M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h8',
  grid:'M2.5 3.5h19v17h-19zm0 5h19m0 6h-19m6-6v12m6-12v12',
  down:'m6 9 6 6 6-6', right:'m10 6 6 6-6 6',check:'m4 12 5 5L20 6',plus:'M12 4v16M4 12h16',minus:'M4 12h16',
  sword:'m4 20 4-4m-3-4 7 7m-4-5L18 3l3-1-1 4-10 10m5-3 2 2M3 2l2 6 3 3m8 5 4 4m-7-1 6-6', 
  flag:'M5 22V3q5-3 9 0t6 0v11q-3 2-7 0t-8 0',
  bolt:'m14 2-11 12h8l-1 8 11-13h-8z',eye:'M1 12C6 2 18 2 23 12 18 22 6 22 1 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  database:'M4 5.5C4 1 20 1 20 5.5S4 10 4 5.5V18c0 4.5 16 4.5 16 0V5.5M4 12c0 4 16 4 16 0',
  lasso:'M7 17C-3 9 6 1 16 5S22 18 11 18M8 16a2.5 2.5 0 1 0 .01 0M10 20q4 3 10 1',
  reset:'M4 4v6h6M4 10a8.5 8.5 0 1 1 2 8',
  edit:'M5 15 17 3l4 4L9 19l-6 2zM14 6l4 4',
  target:'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5m0 5L22 2m-5 5V3m0 4h4',
  sliders:'M2 7h3m5 0h12M2 17h11m6 0h3M10 7A2.5 2.5 0 1 1 5 7a2.5 2.5 0 1 1 5 0m9 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  stack:'m12 3-10 5 10 5 10-5zm-10 9 10 5 10-5m-20 4 10 5 10-5',
  users:'M2 20a7 7 0 0 1 14 0M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0m4 4c5-1 5-7 0-8m1 10q4 1 4 6',
  coin:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zm-9-5-3 5 3 5 3-5z',
  star:'m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  cross:'m6 6 12 12M6 18 18 6',
  rune:'M12 1 6 12l6 11 6-11-6-11zm0 5v12M2 12h20M5 16 3 9m16 7 2-7',
  link:'M9 8 6 8l-4 4 5 5 4-4m4 3 3-1 4-4-5-5-4 4m-6 5 10-6',
};
export const icon=(n,cl='')=>`<svg class="ic ${cl}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[n]}"/></svg>`;
export const insignia=`<img class="sig" src="crown/oils/gold-crest.webp" alt="">`;
export const frame=`<svg class="edge" viewBox="0 0 56 56" fill="none"><path stroke="#b7864e" d="M52 6H18l-6 6-6 6v34M0 26 26 0M9 34V23L23 9h11M1 16 16 1"/><path fill="#efd595" d="M17 5l-5 1 5 3 4-3zM5 17l1-5 3 5-3 4zM2 2l5 1-4 5zM24 7l30-1-30-1zM7 24 6 54 5 24z"/></svg>`;
export function relic(name){
 const p={
   helm:'M4 13 6 6 12 3 18 6 21 12 20 18 14 22 8 20 5 16ZM4 11 19 14 18 16 5 14ZM7 7 3 6 1 2 9 3 12 5ZM11 4 14 13 16 5ZM10 15v5m3-4v6m3-6v5',
   cape:'M12 3 18 6 21 21 17 19 14 22 11 18 7 21 3 19 7 6ZM7 7 12 10 18 6ZM11 9 8 20ZM15 8l2 11',
   shield:'M12 2 3 6 5 16 12 22 19 16 21 6ZM12 4v16M4 7l8 5 8-5M12 6l3 6-3 5-3-5Z',
   sword:'M21 2 20 7 9 17 6 14 17 3ZM4 12 12 20M2 21l6-6M15 7 8 14',
   coin:'M12 2 19 5 22 12 19 19 12 22 5 19 2 12 5 5ZM12 5 8 12 12 18 16 12Z',
   ring:'M4 11 8 7 16 7 20 11 20 18 16 22 8 22 4 18ZM7 11 7 17 10 19 15 19 17 16 17 11 13 9ZM6 5 9 2 15 2 18 5 12 12Z',
   bottle:'M9 2h6v7l6 7-3 6H6l-3-6 6-7ZM6 13l5 2 6-3 3 5-4 4H7l-3-5Z',
   boot:'M7 3h11l-2 12 6 4-1 3H6l2-13ZM7 4 17 4 17 8 6 8ZM8 12l8 1M8 17l9-1'
 }[name];
 const [light,shade]=({helm:['#f7e3ac','#637484'],shield:['#e9b24e','#335779'],cape:['#ee6944','#8b1832'],sword:['#d0e1db','#738797'],coin:['#ffe28a','#be7d2b'],ring:['#9cdcc4','#257866'],bottle:['#d6a6fa','#764599'],boot:['#f6b35c','#7f4431']})[name];
 return `<span class="relic"><svg viewBox="0 0 24 24" stroke-width="1" stroke-linejoin="round" fill-rule="evenodd"><path fill="${shade}" stroke="${light}" d="${p}"/><path fill="${light}" stroke="none" d="m2 6 1-3 1 3-1 2zM20 3l1-2 1 2-1 2z"/></svg></span>`;
}


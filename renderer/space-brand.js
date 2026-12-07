/* Original Yuwol crescent and guiding spark, recoloured from the space theme. */
(() => {
  'use strict';
  function palette(color) {
    const hex = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#c8d8cb';
    const [r,g,b] = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255);
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
    const h=d===0?0:((max===r?(g-b)/d+(g<b?6:0):max===g?(b-r)/d+2:(r-g)/d+4)*60);
    const s=d===0?0:Math.max(35,Math.min(78,d/(1-Math.abs(2*l-1))*100+18));
    return { hex, light:`hsl(${Math.round(h)} ${s}% ${l<.4?82:72}%)`,mid:`hsl(${Math.round(h+14)} ${s}% 53%)`,dark:`hsl(${Math.round(h+24)} ${s}% ${l<.4?48:30}%)` };
  }
  function logo(color) {
    const p=palette(color);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none"><defs><linearGradient id="moon" x1="63" y1="42" x2="205" y2="226" gradientUnits="userSpaceOnUse"><stop stop-color="${p.light}"/><stop offset=".55" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.dark}"/></linearGradient></defs><path d="M181 37C133 21 82 42 57 84C29 133 47 196 96 222C145 248 204 226 229 180C193 197 151 184 131 151C109 115 123 67 160 47C167 43 174 40 181 37Z" fill="url(#moon)"/><path d="M198 66C198 81 208 91 223 91C208 91 198 101 198 116C198 101 188 91 173 91C188 91 198 81 198 66Z" fill="${p.light}"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  }
  function nextName(spaces) { const names=new Set(spaces.map(s=>s.name));let n=1;while(names.has(`궤도 - ${n}`))n++;return `궤도 - ${n}`; }
  const api=Object.freeze({logo,palette,nextName});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else window.OrbitSpaceBrand=api;
})();

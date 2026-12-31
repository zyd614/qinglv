"use strict";
const roomRepeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
// Each sprite uses the same alpha atlas, and keeps its original floor anchor.
const homeSprites={
  sofa:[4,148,504,274,294],lamp:[668,22,202,468,86],shelf:[1095,10,346,489,177],
  table:[15,605,481,346,172],plant:[554,542,414,452,136],cat:[1137,552,297,397,88]
};
function furnitureArt(key) {
  if (homeSprites[key]) {
    const [x,y,w,h,width]=homeSprites[key],height=width*h/w;
    return `<svg x="${-width/2}" y="${-height}" width="${width}" height="${height}" viewBox="${x} ${y} ${w} ${h}" overflow="hidden">
      <image href="/coast-home.webp" width="1536" height="1024"/></svg>`;
  }
  const art={
    rug:`<ellipse rx="203" ry="60" fill="#814732" opacity=".22" cy="5"/><ellipse rx="203" ry="60" fill="#f5d7a1"/>
      <ellipse rx="187" ry="51" fill="#e6ae6e" stroke="#bd684c" stroke-width="5" stroke-dasharray="8 5"/>
      <ellipse rx="170" ry="43" fill="none" stroke="#ffdfa5" stroke-width="3"/>
      ${roomRepeat(11,i=>`<path transform="translate(${(i-5)*27} 0)" d="M-10 0 0-10 10 0 0 10Z" fill="#f8d094"/>`)}`,
    radio:`<path d="M34-66 54-118" stroke="#50383c" stroke-width="4"/><rect x="-60" y="-70" width="120" height="69" rx="13" fill="#bc6445"/>
      <rect x="-55" y="-66" width="110" height="58" rx="10" fill="#ffc579"/><circle cx="-23" cy="-36" r="24" fill="#764738"/>
      ${roomRepeat(5,i=>`<path d="M-42 ${i*7-50}h38" stroke="#d99056" stroke-width="3"/>`)}
      <path d="M10-49H45" stroke="#874336" stroke-width="12"/><circle cx="29" cy="-25" r="10" fill="#fff0c9"/>`,
    easel:`<path d="M-43 0L0-163 43 0M0-140V-5" stroke="#8c523b" stroke-width="8" fill="none"/>
      <rect x="-54" y="-138" width="108" height="90" fill="#fff1cd"/><path d="M-47-131H47V-55H-47Z" fill="#7fb4be"/>
      <circle cx="19" cy="-108" r="13" fill="#ffdb87"/><path d="M-47-55V-76L-19-112 10-80 27-89 47-67V-55Z" fill="#397475"/>`
  };
  return art[key];
}
function hearthCat() {
  return `<g id="hearthCat" transform="translate(562 412)" ${roomView.draft?'aria-hidden="true"':'role="button" tabindex="0" aria-label="摸摸'+esc(petName())+'"'}>
    <ellipse rx="49" ry="11" fill="#5a3020" opacity=".25"/>
    <g class="kitty-head">${furnitureArt("cat")}
      ${roomHas("scarf")?'<path d="M-24-65Q-2-54 20-65L16-55 3-52 15-31 4-28-4-52-24-56Z" fill="#b84141"/>':""}</g>
    ${roomHas("ball")?'<circle cx="-47" cy="-11" r="15" fill="#c25660"/><path d="M-60-15l19 15m-15-22 18 15" stroke="#ffada8" stroke-width="3"/>':""}
    <path class="kitty-love" d="M-3-110q-35-24-13-31 9-2 13 6 8-12 18-4 10 9-18 29" fill="#e85351" stroke="#ffe7cc" stroke-width="3"/>
    <rect x="-55" y="-115" width="112" height="118" fill="transparent"/>
  </g>`;
}
function livingScene(positions,period,season,flowers) {
  const night=period==="夜晚",dusk=period==="黄昏";
  const entries=Object.entries(positions).filter(([key])=>!togetherCatalog.items[key]||roomHas(key));
  entries.sort(([a,p],[b,q])=>(a==="rug"?0:p.y)-(b==="rug"?0:q.y));
  const colors={winter:"#fff",spring:"#ffc1d4",autumn:"#ef953e",summer:"#fff9ad"};
  return `<svg id="livingScene" class="cottage-art ${night?"lit":""}" viewBox="0 0 800 460" role="group" aria-label="客厅 · ${period}">
    <defs><radialGradient id="bulb"><stop stop-color="#fff2a4"/><stop offset="1" stop-color="#ffba52" stop-opacity="0"/></radialGradient>
      <clipPath id="seaWindow"><rect x="271" y="61" width="240" height="154"/></clipPath></defs>
    <image href="/coast-${night?'night':'day'}.webp" width="800" height="460" preserveAspectRatio="xMidYMid slice"/>
    ${dusk?'<rect width="800" height="460" fill="#fc7444" opacity=".28" class="room-sunset"/>':""}
    <g clip-path="url(#seaWindow)" fill="${colors[season]}" pointer-events="none">
      ${roomRepeat(18,i=>`<ellipse class="window-speck" cx="${277+i*89%231}" cy="${72+i*61%149}" rx="${season==="autumn"?4:2}" ry="2"/>`)}
    </g>
    ${roomHas("lights")||state.festival?`<path d="M4 12Q168 90 311 7T795 12" fill="none" stroke="#986448" stroke-width="2"/>${roomRepeat(15,i=>`<g transform="translate(${16+i*54} ${20+Math.sin(i*.55)*22})"><circle r="18" fill="url(#bulb)"/><circle class="room-star" r="4" fill="#fff9be"/></g>`)}`:""}
    ${flowers?`<g transform="translate(493 227)">${roomRepeat(Math.min(5,flowers),i=>{
      const [x,y]=[[0,-53],[-17,-44],[17,-44],[-10,-32],[10,-32]][i];
      return `<path d="M0-17Q${x}-27 ${x} ${y}" stroke="#407254" stroke-width="3" fill="none"/>
        <g transform="translate(${x} ${y})">${roomRepeat(5,n=>`<circle transform="rotate(${n*72})" cy="-5" r="4.5" fill="${i%2?"#ff8b80":"#fff7cc"}"/>`)}
          <circle r="4" fill="#f2ac33"/></g>`;
    })}<path d="M-14-22H14L10 0H-10Z" fill="#cc634a"/><path d="M0-23Q-15-20-17-35Q-2-37 0-23Q2-37 17-35Q15-20 0-23" fill="#478162"/></g>`:""}
    ${entries.map(([key,p])=>`<g data-furniture="${key}" transform="${roomTransform(p)}">
      ${key==="lamp"?'<circle cy="-160" r="122" fill="url(#bulb)" class="room-glow" pointer-events="none"/>':""}
      ${key!=="rug"?`<ellipse rx="${togetherCatalog.furniture[key][3]}" ry="10" fill="#4c2018" opacity=".23"/>`:""}
      ${furnitureArt(key)}
      ${key==="table"?'<path class="tea-steam" d="M-55-61q-6-6 0-13t0-12" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>':""}
    </g>`).join("")}
    ${roomHas("cat")?hearthCat():""}
  </svg>`;
}

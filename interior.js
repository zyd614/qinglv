"use strict";
const roomRepeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
function furnitureArt(key) {
  const wood="#8e5039",feet='<path d="M-58-33l-4 31m120-31 4 31" stroke="#693b35" stroke-width="9" stroke-linecap="round"/>';
  const leaf=(x,y,a)=>`<g transform="translate(${x} ${y}) rotate(${a})"><path d="M0 0Q-35-23 0-54Q35-23 0 0" fill="${a<0?"#38746a":"#649469"}"/><path d="M0 2v-44" stroke="#bad09a" stroke-width="2"/></g>`;
  const art={
    rug:`<ellipse rx="203" ry="60" fill="#814732" opacity=".22" cy="5"/><ellipse rx="203" ry="60" fill="#f5d7a1"/>
      <ellipse rx="187" ry="51" fill="#e6ae6e" stroke="#bd684c" stroke-width="5" stroke-dasharray="8 5"/>
      <ellipse rx="170" ry="43" fill="none" stroke="#ffdfa5" stroke-width="3"/>
      ${roomRepeat(11,i=>`<path transform="translate(${(i-5)*27} 0)" d="M-10 0 0-10 10 0 0 10Z" fill="#f8d094"/>`)}`,
    lamp:`<ellipse rx="30" ry="8" fill="#683c33"/><path d="M0 0v-168" stroke="#805038" stroke-width="7"/>
      <path d="M26-135v45" stroke="#ad6838" stroke-width="2"/><circle cx="26" cy="-87" r="4" fill="#cf8c48"/>
      <circle cy="-140" r="135" fill="url(#bulb)" class="room-glow" pointer-events="none"/>
      <path d="M-52-128-30-191H30L52-128Z" fill="#ffd683"/><path d="M-30-191H-12L-26-128H-52Z" fill="#e5a359"/>
      <path d="M10-191H22L39-128H18Z" fill="#ffeab1"/><ellipse cy="-128" rx="52" ry="7" fill="#fff5bf"/>`,
    sofa:`<path d="M-111-31l-5 28h15l5-29m208 1 5 28h-15l-5-28" fill="${wood}"/>
      <rect x="-131" y="-123" width="262" height="101" rx="29" fill="var(--seat-shade)"/>
      ${[-121,1].map(x=>`<rect x="${x}" y="-124" width="120" height="87" rx="18" fill="var(--seat)"/>
        <path d="M${x+15}-113h88" stroke="#fff" opacity=".28" stroke-width="4" stroke-linecap="round"/>
        <circle cx="${x+60}" cy="-92" r="4" fill="var(--seat-shade)"/>`).join("")}
      <rect x="-118" y="-64" width="236" height="49" rx="12" fill="var(--seat-shade)"/>
      <rect x="-116" y="-65" width="232" height="30" rx="10" fill="var(--seat)"/>
      <path d="M-110-63H110" stroke="#ffefd4" stroke-width="4" opacity=".38"/>
      ${[-1,1].map(s=>`<g transform="scale(${s} 1)"><rect x="103" y="-77" width="43" height="62" rx="13" fill="var(--seat-shade)"/>
        <rect x="103" y="-83" width="43" height="25" rx="11" fill="var(--seat)"/>
        <g transform="translate(74 -80) rotate(11)"><rect x="-27" y="-27" width="54" height="54" rx="11" fill="${s===1?"#f0be62":"#fff2cb"}"/>
        <path d="M-17 0Q-23-21 0-11Q24-20 17 0L0 15Z" fill="${s===1?"#ffeda9":"#dc7e5d"}"/></g></g>`).join("")}`,
    table:`${feet}<rect x="-85" y="-60" width="170" height="22" rx="10" fill="${wood}"/>
      <rect x="-85" y="-67" width="170" height="18" rx="9" fill="#e5a163"/>
      ${[-37,30].map(x=>`<g transform="translate(${x} -65)"><circle cx="12" cy="-10" r="7" fill="none" stroke="#fff4d3" stroke-width="4"/>
        <path d="M-13-19H13Q14 3 0 3Q-14 3-13-19" fill="#fff5dc"/><ellipse cy="-18" rx="11" ry="3" fill="#94553b"/>
        <path class="tea-steam" d="M1-25q-7-7 0-13t0-13" fill="none" stroke="white" stroke-linecap="round" stroke-width="3"/></g>`).join("")}`,
    shelf:`<rect x="-89" y="-176" width="178" height="176" rx="6" fill="#905338"/>
      <rect x="-79" y="-166" width="158" height="147" fill="#653c34"/>
      ${[0,1].map(j=>`<g transform="translate(0 ${j*57-106})">
        ${roomRepeat(10,i=>`<rect x="${i*14-71}" y="${-29-i*7%19}" width="${i%2?12:10}" height="${29+i*7%19}" rx="2" fill="${["#c8654e","#97b9ae","#d6a058","#daba94","#74907c"][(i+j)%5]}"/>`)}
        <path d="M-78-13h145" stroke="#efc581" stroke-width="2" stroke-dasharray="9 5"/><path d="M-83 4H83" stroke="#bf7f4d" stroke-width="9"/></g>`).join("")}
      ${[-1,1].map(i=>`<rect x="${i*40-38}" y="-39" width="76" height="31" rx="3" fill="#b87349"/><circle cx="${i*40}" cy="-25" r="4" fill="#e9b26c"/>`).join("")}
      <path d="M-92-176H92" stroke="#bf8051" stroke-width="10"/><path d="M-56-180q-29-31 0-42q29 11 0 42" fill="#74a4a6"/>
      <path d="M-56-213v-31l16-12m-16 23-13-13" fill="none" stroke="#547665" stroke-width="3"/>
      <circle cx="-69" cy="-245" r="9" fill="#f8b1a0"/><circle cx="-40" cy="-256" r="11" fill="#f5da83"/>`,
    plant:`<path d="M0-40Q0-121 39-123M0-50Q-9-103-37-108M0-43L-11-139" stroke="#375742" stroke-width="5" fill="none"/>
      ${leaf(-35,-104,-36)}${leaf(35,-118,34)}${leaf(-9,-134,-8)}${leaf(9,-85,60)}${leaf(-8,-77,-58)}
      <path d="M-37-57H37L27 0H-27Z" fill="#c86343"/><path d="M-42-57H42" stroke="#f19666" stroke-width="14"/>
      <path d="M-27-36H27M-24-23H24" stroke="#f7c493" stroke-width="3" stroke-dasharray="6 3"/>`,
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
  return `<g id="hearthCat" transform="translate(574 401)" role="button" tabindex="0" aria-label="摸摸${esc(petName())}">
    <rect x="-60" y="-100" width="140" height="116" fill="transparent"/>
    <ellipse rx="56" ry="10" fill="#77422b" opacity=".24"/>
    <path class="kitty-tail" d="M17-14q56 13 43-36" fill="none" stroke="#d37938" stroke-width="15" stroke-linecap="round"/>
    <ellipse cx="4" cy="-23" rx="34" ry="25" fill="#e79646"/><ellipse cx="1" cy="-18" rx="18" ry="19" fill="#ffe2af"/>
    ${roomHas("scarf")?'<path d="M-26-38Q4-15 21-39L19-27 5-24 19-7 6-5-3-22-26-29Z" fill="#ad443b"/>':""}
    <g class="kitty-head"><path d="M-36-58-33-91-10-76Q-4-79 5-77L25-91 29-58Q29-32-4-32T-36-58" fill="#f5a953"/>
    <path d="M-12-75l3 10m6-11v10m9-9-2 8" stroke="#c56a32" stroke-width="4" stroke-linecap="round"/>
    <path d="M-25-54q6-9 12 0m7 5q3 6 6 0m4-5q6-9 12 0" stroke="#643a30" stroke-width="3" stroke-linecap="round" fill="none"/>
    <path d="M-41-50l15 2m-14 5 15-1m45-4 14-2m-14 6 14 1" stroke="#914830" stroke-width="1.7"/></g>
    ${roomHas("ball")?'<circle cx="-44" cy="-9" r="15" fill="#c25660"/><path d="M-57-13l19 15m-15-22 18 15" stroke="#ffada8" stroke-width="3"/>':""}
    <path class="kitty-love" d="M-5-102q-35-24-13-31 9-2 13 6 8-12 18-4 10 9-18 29" fill="#e85351" stroke="#ffe7cc" stroke-width="3"/>
  </g>`;
}
function livingScene(positions,period,season,flowers) {
  const night=period==="夜晚",dusk=period==="黄昏";
  const [wall,wall2,top,sky,ground]=night?["#51455c","#292e48","#132348","#8281ad","#795052"]:
    dusk?["#ffdaa2","#d38468","#b56e90","#ffd191","#db9163"]:["#fff2ce","#eabab0","#7ec6df","#fff1c2","#dda071"];
  const hill={winter:"#d4e9ef",spring:"#efa8ac",autumn:"#e19b3f",summer:"#669469"}[season];
  const grad=(id,a,b)=>`<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const windowPath="M232 212V107Q232 26 361 26T490 107V212Z";
  const entries=Object.entries(positions).filter(([key])=>!togetherCatalog.items[key]||roomHas(key));
  entries.sort(([a,p],[b,q])=>(a==="rug"?0:p.y)-(b==="rug"?0:q.y));
  return `<svg id="livingScene" class="cottage-art ${night?"lit":""}" viewBox="0 0 800 460" role="group" aria-label="客厅 · ${period}">
    <defs>${grad("roomWall",wall,wall2)}${grad("roomWindow",top,sky)}${grad("roomFloor",ground,night?"#573b49":"#ba674a")}
      <radialGradient id="bulb"><stop stop-color="#fffdbc"/><stop offset="1" stop-color="#ffba52" stop-opacity="0"/></radialGradient>
      <clipPath id="roomArch"><path d="${windowPath}"/></clipPath></defs>
    <rect width="800" height="315" fill="url(#roomWall)"/>
    ${roomRepeat(26,i=>`<path d="M${i*32} 0v307" stroke="#8e6043" stroke-width="2" opacity=".09"/>`)}
    <rect y="300" width="800" height="160" fill="url(#roomFloor)"/>
    <path d="M0 293H800" stroke="#8a513e" stroke-width="20"/><path d="M0 282H800" stroke="#be774b" stroke-width="6"/>
    <g stroke="#733634" opacity=".32" stroke-width="2">${[322,353,394,446].map(y=>`<path d="M0 ${y}h800"/>`).join("")}
    ${roomRepeat(12,i=>`<path d="M${i*76} 304l${(i-5)*60} 163"/>`)}</g>
    <path d="${windowPath}" fill="none" stroke="#ac674c" stroke-width="22"/>
    <g clip-path="url(#roomArch)"><rect x="220" width="300" height="220" fill="url(#roomWindow)"/>
      ${night?roomRepeat(24,i=>`<circle class="room-star" cx="${244+i*157%230}" cy="${40+i*31%110}" r="${i%2+1}" fill="#fff9c1"/>`):""}
      <circle cx="413" cy="${dusk?131:79}" r="26" fill="#fff7c2"/>
      ${night?'<circle cx="424" cy="70" r="23" fill="#354069"/>':""}
      <path d="M185 203L278 89 364 176 410 142 509 89V210Z" fill="${night?"#465678":"#8fb8b8"}"/>
      <path d="M213 184Q293 133 366 156T520 156V220H213Z" fill="${night?"#213b52":"#5d8b80"}"/>
      ${roomRepeat(10,i=>`<circle cx="${213+i*32}" cy="${201-i*53%20}" r="36" fill="${hill}" opacity="${night ? .35 : .94}"/>`)}
      <path d="M362 19V215M223 117H504" stroke="#ffe4ba" stroke-width="9"/></g>
    <path d="M232 39Q218 118 184 151L171 213Q198 225 224 211L201 154Q248 111 232 39M488 39Q504 118 538 151L551 213Q524 225 498 211L521 154Q472 111 488 39" fill="var(--seat)"/>
    <rect x="211" y="210" width="298" height="12" rx="5" fill="#a76242"/>
    <circle cx="103" cy="85" r="42" fill="#af6242"/><circle cx="103" cy="85" r="35" fill="#fff0cf"/>
    <path d="M103 59V85L121 93" stroke="#704133" stroke-width="5" stroke-linecap="round" fill="none"/>
    <g class="room-pendulum"><path d="M103 126v41" stroke="#874c37" stroke-width="4"/><circle cx="103" cy="168" r="11" fill="#d29a43"/></g>
    ${roomHas("lights")||state.festival?`<path d="M510 0Q650 145 800 0" fill="none" stroke="#774334" stroke-width="3"/>${roomRepeat(9,i=>`<circle class="room-star" cx="${511+i*36}" cy="${6+4.5*i*(8-i)}" r="7" fill="#fff497"/>`)}`:""}
    ${flowers?`<g transform="translate(454 209)">${roomRepeat(Math.min(5,flowers),i=>{
      const [x,y]=[[0,-53],[-17,-44],[17,-44],[-10,-32],[10,-32]][i];
      return `<path d="M0-17Q${x}-27 ${x} ${y}" stroke="#407254" stroke-width="3" fill="none"/>
        <g transform="translate(${x} ${y})">${roomRepeat(5,n=>`<circle transform="rotate(${n*72})" cy="-5" r="4.5" fill="${i%2?"#ff8b80":"#fff7cc"}"/>`)}
          <circle r="4" fill="#f2ac33"/></g>`;
    })}<path d="M-14-22H14L10 0H-10Z" fill="#cc634a"/><path d="M0-23Q-15-20-17-35Q-2-37 0-23Q2-37 17-35Q15-20 0-23" fill="#478162"/></g>`:""}
    ${night?"":'<path d="M234 309h248L260 460H0Z" opacity=".24" fill="#fff8b0"/>'}
    ${entries.map(([key,p])=>`<g data-furniture="${key}" transform="${roomTransform(p)}">
      ${key!=="rug"?`<ellipse rx="${togetherCatalog.furniture[key][3]}" ry="10" fill="#561f23" opacity=".22"/>`:""}
      ${furnitureArt(key)}</g>`).join("")}
    ${roomHas("cat")?hearthCat():""}
    ${night?'<rect width="800" height="460" fill="#19214d" opacity=".16" pointer-events="none"/>':""}
  </svg>`;
}

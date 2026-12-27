"use strict";
// The same little faces appear in the picker, the calendar and the monthly breakdown.
function moodStamp(mood) {
  const color={"想你":"#f3a199","开心":"#ffce60","平静":"#90cdbe","抱抱":"#eab6d2",
    "想见面":"#f5af65","疲惫":"#c1b5ea","低落":"#8fc4e2","烦心":"#ed8c72"}[mood];
  const face={
    "想你":'<path d="M13 22q5 6 10 0"/><path fill="#b73d4a" stroke="none" d="M10 18q-9-6-4-9 3-1 4 2 3-5 6-1 2 3-6 8m16 0q-9-6-4-9 3-1 4 2 3-5 6-1 2 3-6 8"/>',
    "开心":'<path d="M8 15q3-7 6 0m8 0q3-7 6 0M10 21h16q-8 14-16 0Z" fill="#fff8df"/>',
    "平静":'<path d="M8 15q3 4 6 0m8 0q3 4 6 0M14 23q4 3 8 0"/>',
    "抱抱":'<path d="M9 14q3-5 6 0m6 0q3-5 6 0M16 19q2 3 4 0"/><path d="M3 23q6-4 13 7m17-7q-6-4-13 7" stroke="#fff1de" stroke-width="6"/>',
    "想见面":'<circle cx="11" cy="14" r="1.7"/><circle cx="25" cy="14" r="1.7"/><ellipse cx="18" cy="23" rx="3" ry="4" fill="#fff1d1"/>',
    "疲惫":'<path d="M8 15h6m8 0h6M15 24q3-3 6 0M24 3h7l-7 6h7" stroke-linejoin="round"/>',
    "低落":'<path d="M8 15q3 3 6 0m8 0q3 3 6 0M14 25q4-5 8 0"/><path d="M27 18q-6 9 0 9t0-9" stroke="none" fill="white"/>',
    "烦心":'<path d="M8 11l6 4m8 0 6-4M11 17v1m14-1v1M13 25q5-6 10 0"/>'
  }[mood];
  if (!face) return "";
  return `<svg class="feeling" viewBox="0 0 36 36" aria-hidden="true">
    <path fill="${color}" d="M18 1Q34 1 35 18 35 34 18 35 1 34 1 18 2 1 18 1"/>
    <path d="M6 10q4-6 10-6" stroke="white" stroke-width="2" stroke-linecap="round" fill="none" opacity=".5"/>
    <g fill="none" stroke="#533b36" stroke-width="2.5" stroke-linecap="round">${face}</g></svg>`;
}

function moodLandscape(records) {
  const feelings=records.map(r=>r.mood);
  const rain=feelings.some(m=>["低落","烦心"].includes(m));
  const evening=!rain&&feelings.some(m=>["疲惫","想你"].includes(m));
  const blue=state.user.theme==="ocean";
  const [sky,haze,sun,far,near]=rain?["#768fa4","#d9deda","#f8ebcb","#9db6ba","#577f81"]:
    evening?["#454d79","#ecac9d","#fcf2ce","#a38a96","#645878"]:
    blue?["#82bdd1","#f7edcf","#fff3bf","#86b2b0","#4a888a"]:["#f3b7a6","#ffe6bf","#fff3c9","#d3937a","#a7625a"];
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
  const cloud=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><path class="sky-drift" fill="#fff6de" d="M-89 0Q-84-17-57-13Q-42-40-13-24Q15-69 52-19Q83-23 93 0Z"/></g>`;
  const twig=(x,y,s,angle)=>`<g transform="translate(${x} ${y}) scale(${s}) rotate(${angle})">
    <path d="M0 10Q-27-38 10-106" fill="none" stroke="#374f49" stroke-width="4"/>
    ${repeat(6,i=>`<g transform="translate(${-8+Math.abs(2-i)*3} ${-i*15-14}) rotate(${i%2?37:-52})">
      <path d="M0 0Q-26-18 0-47Q28-16 0 0" fill="${["#466c5d","#759272","#6f8c6c","#96aa78"][i%4]}"/>
      <path d="M0 0V-35" stroke="#f7e7ab" opacity=".34" stroke-width="2"/></g>`)}
    <circle cy="-113" cx="12" r="8" fill="#ffac77"/><circle cy="-99" cx="26" r="6" fill="#e57860"/></g>`;
  const bird=(x,flip,warm,mood)=>{
    const back=warm?"#d46d53":"#346486",wing=warm?"#af4f43":"#23455e";
    const closed=["平静","抱抱","疲惫","低落"].includes(mood);
    return `<g transform="translate(${x} 195) scale(${flip} 1)"><path d="M-9 0v-20M7 0v-20" stroke="#583933" stroke-width="5"/>
      <g class="mood-bird"><path d="M-22-36-80-12-63-5-23-14" fill="${wing}"/>
      <path d="M-43-32Q-35-96 14-87Q45-84 39-36Q38-2 1-5Q-36-5-43-32" fill="${back}"/>
      <path d="M-26-14Q-13-39-4-59Q21-78 39-59Q52-14 10-6Q-12-4-26-14" fill="#fff2d9"/>
      <path d="M-49-31Q-14-62-8-40Q-4-14-49-31" fill="${wing}"/>
      <path d="M-35-32l16-6" stroke="white" opacity=".4" stroke-width="3" stroke-linecap="round"/>
      <path d="M36-53 53-47 37-41Z" fill="#dc8637"/>
      <ellipse cx="9" cy="-42" rx="9" ry="5" fill="#ffb592"/>
      ${closed?'<path d="M11-54q5 6 11 0" stroke="#3c3334" stroke-width="3" fill="none" stroke-linecap="round"/>':
        '<circle class="bird-eye" cx="18" cy="-55" r="4.5" fill="#2d2a33"/><circle cx="19" cy="-57" r="1.3" fill="white"/>'}
      </g></g>`;
  };
  return `<svg class="mood-landscape" viewBox="0 0 560 242" role="img" aria-label="并肩停在窗台的两只小鸟，${rain?"细雨":evening?"暮色":"晴空"}">
    <defs><linearGradient id="feelingSky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".84" stop-color="${haze}"/></linearGradient>
    <radialGradient id="dayGlint"><stop stop-color="${sun}"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient></defs>
    <rect width="560" height="242" fill="url(#feelingSky)"/>
    <circle cx="406" cy="66" r="86" fill="url(#dayGlint)" opacity=".52"/>
    <circle cx="406" cy="66" r="${evening?24:33}" fill="${sun}"/>
    ${evening?repeat(25,i=>`<circle cx="${(i*197+24)%560}" cy="${(i*83+19)%94}" r="${i%3*.45+.7}" fill="#fff5ce"/>`):""}
    <g opacity="${rain ? .6 : .44}">${cloud(90,58,.77)}${cloud(470,93,1.1)}${cloud(197,84,.44)}</g>
    <path fill="${far}" d="M0 117Q93 76 192 141T382 143Q486 91 560 120V242H0Z"/>
    <path fill="${near}" d="M0 149Q60 94 147 163Q255 196 333 171T560 137V242H0Z"/>
    <path fill="${haze}" opacity=".6" d="M0 165Q120 144 292 173T560 157V242H0Z"/>
    ${repeat(15,i=>{
      const y=157+(i*17)%31;
      return `<g transform="translate(${i*41-7} ${y})"><path d="M-10 0h39v34h-39Z" fill="${i%2?"#eadbb9":"#cdaf9b"}"/>
        <path d="M-16 2 9-16 35 2Z" fill="${i%3?"#95615b":"#587577"}"/><path d="M-2 10h7v10h-7m16-10h7v10h-7" fill="${evening?"#ffdc8b":"#846456"}"/></g>`;
    })}
    ${rain?`<g class="fine-rain" stroke="white" opacity=".48" stroke-width="1.6">${repeat(82,i=>`<path d="M${(i*79)%592} ${(i*47)%240-46}l-7 20"/>`)}</g>`:""}
    <path d="M0 194H560V242H0Z" fill="#94564b"/><path d="M0 194H560V210H0Z" fill="#e6a36e"/>
    <path d="M0 196H560" stroke="#ffe4a3" stroke-width="4"/>
    <path d="M23 226h170m-73 8h106m84-15h203" stroke="#c78160" stroke-width="3" stroke-linecap="round"/>
    ${bird(225,1,state.user.theme!=="ocean",records.find(isMe)?.mood)}
    ${bird(335,-1,state.user.theme==="ocean",records.find(r=>!isMe(r))?.mood)}
    ${records.length===2?'<path class="bird-love" d="M280 114q-32-20-17-33 10-6 17 5 7-11 17-5 15 13-17 33" fill="#bd454b" stroke="#ffedca" stroke-width="3"/>':""}
    ${twig(22,249,1.26,23)}${twig(64,255,.83,48)}${twig(562,263,1.6,-17)}${twig(508,262,1,-55)}
    </svg>`;
}

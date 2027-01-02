"use strict";
let installRequest=null;
const installed=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
function refreshInstall() {
  if (state?.space && tab==="install") renderBook();
}
window.addEventListener("beforeinstallprompt",event=>{
  event.preventDefault();
  installRequest=event;
  refreshInstall();
});
window.addEventListener("appinstalled",()=>{
  installRequest=null;
  toast("相遇已添加到桌面。");
  refreshInstall();
});
if ("serviceWorker" in navigator && window.isSecureContext)
  window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(()=>{}));
extraPages.install=()=>{
  const here=installed();
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  const devices=[
    ["iPhone 与 iPad","用 Safari 打开相遇，轻点分享，选择「添加到主屏幕」，确认添加。"],
    ["安卓手机","在 Chrome 中打开浏览器菜单，选择「添加到主屏幕」或「安装应用」。"],
    ["电脑","在 Chrome 或 Edge 的地址栏或浏览器菜单中选择安装此应用。"]
  ];
  if (!ios) devices.unshift(devices.splice(/Android/.test(navigator.userAgent)?1:2,1)[0]);
  return `<section class="install-page"><h1>添加到桌面</h1><div class="duo-grid"><div class="app-preview"><img src="/mark-${edition}-192.png" alt="">
    <div><h2>${here?"已从桌面打开":"把相遇放在手边"}</h2>
    <p>轻点图标，回到你们的空间。登录状态取决于浏览器设置。</p></div>
    ${!here&&installRequest?doBtn("installApp","安装相遇","download","primary"):""}</div>
    ${panel("添加方法",devices.map(([k,v],i)=>lineItem(k,v,"",icon(i===0?"sparkles":"chevron-right"))).join("")+
      `<p class="sub">仅在你信任的设备上安装。查看私人内容需要联网，离线页不会保存照片或消息。</p>`)}</div></section>`;
};
extraActions.installApp=async()=>{
  if (!installRequest) return;
  const request=installRequest;
  installRequest=null;
  await request.prompt();
  await request.userChoice;
  refreshInstall();
};

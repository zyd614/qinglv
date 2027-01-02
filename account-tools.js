"use strict";
function bytes(n) {
  if (!n) return "0 B";
  const i=Math.min(3,Math.floor(Math.log(n)/Math.log(1024)));
  return (n/1024**i).toFixed(i?2:0)+" "+["B","KiB","MiB","GiB"][i];
}
const recycledNames={goal:"存钱目标",deposit:"存入记录",expense:"账单",song:"歌曲",plan:"日程",trip:"足迹",
  event:"纪念日",wishes:"心愿",messages:"留言",dailies:"日常"};
function sharedPortraits() {
  const badges=sharedBadges(state);
  const member=p=>{
    const pin=rowsOf("pinbadge").find(r=>r.author===p.id);
    const badge=badges.find(b=>b.earned&&b.key===pin?.badge);
    return `<div class="portrait-person">${avatar(p)}
      <b>${esc(p.name)}</b>
      ${badge?`<button class="portrait-pin" data-do="viewBadge" data-value="${badge.key}">${medal(badge)}${badge.name}</button>`:
        p.id===state.user.id?goPage("awards","挑枚徽章","link","award"):'<small>还没佩戴</small>'}</div>`;
  };
  return `<section class="portrait-spread">
    <div class="portrait-view"><div class="hero-art"></div>
      <p>相伴第 <strong>${daysTogether()}</strong> 天</p>
      <time datetime="${state.space.since}">${memoryDate(state.space.since)} 起</time></div>
    <div class="portrait-pair">${member(state.user)}${icon("heart")}${member(partner())}</div>
  </section>`;
}
function profilePage() {
  const me=state.user;
  return `<section class="personal-page">
    <header class="personal-heading"><h1>个人资料</h1>${action("profile","修改资料","pencil")}</header>
    <div class="personal-layout">${sharedPortraits()}
      <section class="personal-lines">
        <div><span>账号</span><b>${esc(me.username)}</b></div>
        <div><span>性别</span><b>${esc(me.gender)}</b></div>
        <div><span>生日</span><b>${me.birthday?memoryDate(me.birthday):"尚未填写"}</b></div>
        <div><span>在线状态</span>${doBtn("presence",me.appearance.visible?"对方可见 · 隐藏":"已隐藏 · 显示",me.appearance.visible?"eye":"eye-off","link")}</div>
        ${doBtn("editShortcuts","调整首页常用入口","sliders-horizontal","link")}
        ${goPage("theme","空间装扮","link","palette")}${goPage("awards","相伴徽章","link","award")}
        ${goPage("privacy","数据与隐私","link","shield-check")}
      </section>
    </div></section>`;
}
function pairingPage() {
  const req=state.separation;
  const status=!req?"已配对":req.ready?"双方已确认解绑":req.mine?"等待对方确认解绑":"对方申请了解绑";
  return `<section class="personal-page">
    <header class="personal-heading"><h1>配对管理</h1>${doBtn("since","修改相伴日期","pencil","link")}</header>
    <div class="personal-layout">${sharedPortraits()}
      <div class="personal-lines"><div><span>当前状态</span><b>${status}</b></div>
        <section><h2>解除配对</h2>
          <p>双方同意后有 24 小时冷静期，再由管理员处理。解绑后原空间封存，请先导出需要保留的记录。</p>
          ${goPage("privacy","导出与隐私","link","download")}
          ${serviceButton("separation",req?"查看解绑进度":"查看解绑流程","heart-handshake")}
        </section></div>
    </div></section>`;
}
function personalControls() {
  return `<div class="data-actions">
    ${doBtn("personalZip","导出我的数据","download","primary")}
    ${doBtn("clearPersonal","清理个人资料","eraser","outline")}
    ${doBtn("closeAccount","注销账号","user-round-x","outline warn")}
    </div><p class="sub">操作前需要验证当前密码。历史配对封存后无法自行导出，请在解绑前保存需要的记录。</p>`;
}
function privacyPage() {
  const {album,recycle}=state.privacy;
  const percent=100*album.used/album.limit;
  const quota=`<div class="amount-panel"><div class="paper-head"><b>${album.count} 张照片 · ${album.voices} 条语音 · ${album.tracks} 首歌</b><b>${percent.toFixed(1)}%</b></div>
    ${progress(album.used,album.limit)}<p>${bytes(album.used)} / ${bytes(album.limit)} · 剩余 ${bytes(Math.max(0,album.limit-album.used))}</p></div>
    <p class="sub">日常照片、每日合拍、信箱图片、语音和音乐共用额度，头像与背景单独计算。额度用完不影响阅读或写文字。</p>
    ${goPage("album","打开相册","link","images")}`;
  const deleted=recycle.map(r=>lineItem(esc(r.label),`${recycledNames[r.kind]} · ${time(r.expires)} 前可恢复`,
    doBtn("restoreMine","恢复","rotate-ccw","soft",r.id))).join("");
  return `<div class="duo-grid privacy-layout"><section class="stack">
    <section class="personal-export"><div><h2>保留一份副本</h2>
      <p>导出自己的记录与附件。ZIP 未加密，请妥善保管。解绑后将无法自行导出原空间记录。</p></div>
      ${doBtn("personalZip","导出我的数据","download","primary")}</section>
    ${panel("共享媒体容量",quota)}
    ${panel("位置分享",`<p class="sub">${state.distance.mine?"本次大致位置已提交，随时可结束分享。":"没有分享你的位置。"}</p>`+goPage("distance","管理位置分享","link","map-pinned"))}
    ${panel("在线状态",`<p class="sub">开启后，对方可以看到你正在使用相遇。打开信箱并看到新留言时，会发送已读回执。</p>`+
      doBtn("presence",state.user.appearance.visible?"隐藏我的在线状态":"显示我的在线状态",state.user.appearance.visible?"eye-off":"eye","outline"))}
    </section><section class="stack">${panel("我的回收站",`<p class="sub">保留 7 天，只能恢复你创建的心愿和生活记录。被审核删除的日常与留言需联系站长处理。</p>`+
      (deleted||blank("暂无可恢复的记录。","archive-restore")))}
    ${panel("解除配对",`<p class="sub">先查看申请进度和冷静期。解绑后，双方的原空间记录都会封存。</p>`+
      goPage("pairing","配对管理","link","heart-handshake"))}
    ${panel("清理与注销",`<p class="sub">清理个人资料会保留账号和双人手记。注销账号需先完成解绑。这两项操作都无法从回收站恢复。</p>
      <div class="data-actions">${doBtn("clearPersonal","清理个人资料","eraser","outline")}
        ${doBtn("closeAccount","注销账号","user-round-x","outline warn")}</div>`)}
    </section></div>`;
}
extraPages.privacy=privacyPage;
document.getElementById("unpairedPrivacy").onclick=()=>openEditor("我的数据与账号",personalControls());
function verifyBox(task,info,action,confirm=false) {
  const fields=`<p class="sub">${info}</p>
    ${inputBox("password","当前密码","password","","required autocomplete=current-password maxlength=128")}
    ${confirm?inputBox("confirm","请输入「"+task+"」确认","text","","required autocomplete=off"):""}`;
  openEditor(task,fields,task,async data=>{
    if (confirm && data.confirm!==task) throw new Error("请按提示输入确认文字。");
    await action(data);
  });
}
async function downloadPersonal(data) {
  const me=state.user.id;
  await loadGroup("exportScripts");
  const pack=await api("privacy/export","POST",data);
  const parts=[];
  let error,ended=false;
  const archive=new fflate.Zip((err,chunk,final)=>{
    if (err) error=err;
    else parts.push(new Blob([chunk]));
    ended=final;
  });
  const add=(name,bytes)=>{
    const entry=new fflate.ZipPassThrough(name);
    archive.add(entry);
    entry.push(bytes,true);
    if (error) throw error;
  };
  const media=[pack.profile,pack.profile.appearance,...pack.album,...pack.messages,...pack.activities.filter(r=>r.track||r.kind==="surprise"&&r.image)]
    .filter(row=>row?.image||row?.voice||row?.track);
  const headers={"X-Encounter-User":me};
  if (pack.space) headers["X-Encounter-Space"]=pack.space.id;
  for (const [i,row] of media.entries()) {
    if (!$("modal").open) return;
    $("save").textContent=`正在整理文件 ${i+1} / ${media.length}`;
    const key=row.track?"track":row.voice?"voice":"image";
    const response=await fetch(row[key],{headers});
    const ext=response.headers.get("content-type")?.match(/^(?:image|audio)\/(png|jpeg|webp|mp4|webm|ogg|mpeg)/)?.[1];
    if (!response.ok||!ext) throw new Error("有文件未能读取，请重新导出。");
    const folder={track:"music",voice:"voices",image:"images"}[key];
    row[key]=`${folder}/${row===pack.profile.appearance?"background":row.id}.${ext==="mpeg"?"mp3":ext}`;
    add(row[key],new Uint8Array(await response.arrayBuffer()));
  }
  add("my-data.json",fflate.strToU8(JSON.stringify(pack,null,2)));
  archive.end();
  if (error || !ended) throw new Error("打包失败，请重新导出。");
  const link=document.createElement("a");
  link.download="相遇-个人数据-"+localToday()+".zip";
  link.href=URL.createObjectURL(new Blob(parts,{type:"application/zip"}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  toast("已生成私人数据包，请妥善保管。");
}
Object.assign(extraActions,{
  presence:()=>change("appearance","PATCH",{visible:!state.user.appearance.visible}),
  restoreMine:id=>change("privacy/restore","POST",{id}),
  personalZip:()=>verifyBox("导出我的数据","浏览器会生成未加密的 ZIP，包含你的资料、头像、背景、反馈和当前空间里你发布的日常、照片、留言、语音、音乐、心愿与互动。合拍只导出你拍的部分。共同编辑的回忆册只包含能确认由你修改的内容。未到期信件不包含正文。",downloadPersonal),
  clearPersonal:()=>verifyBox("清理资料","将结束位置分享，清除头像、背景照片、邮箱、生日、心情与历史、小事里的个人想做标记和感想、自己创建的合拍关联、静音偏好、收藏、反馈和邀请码，同时退出榜单。保留账号、昵称和双人手记。这项操作不进入回收站。",
    async data=>{await change("privacy/clear","POST",data);clearDailyDraft();toast("资料已清理。");},true),
  closeAccount:()=>{
    if (state.space) return openEditor("注销前先解除配对",`<p class="sub">请先导出资料，然后完成解绑。双方确认后有 24 小时冷静期，待管理员批准后可重新登录注销。</p>
      <div class="data-actions">${doBtn("personalZip","导出我的数据","download","primary")}${serviceButton("separation","配对管理","heart-handshake")}</div>`);
    verifyBox("注销账号","当前账号将永久失效，所有设备退出登录。个人资料、你在历史空间发布的内容和相关游戏进度将清除，原伴侣的独立记录保留。历史关联仅保留匿名编号。备份有保留期，不会同步立即清除。",
      async data=>{await api("privacy/close","POST",data);signOut();},true);
  }
});

function cloudRow(title,value) {
  return `<div class="ops-detail"><span>${title}</span><b>${value}</b></div>`;
}
function storageGauge(label,value,gb,partial=false) {
  const ratio=value/(gb*1e9),percent=ratio>0&&ratio<.001?"<0.1":(ratio*100).toFixed(1);
  return `<div class="capacity-scale" data-level="${ratio>=1?"high":ratio>=.8?"watch":"normal"}">
    <div><span>${label}</span><b>${partial?"至少 ":""}${esc(percent)}%</b></div>
    <progress max="100" value="${Math.min(100,ratio*100)}" aria-label="${label}"></progress>
    <small>${partial?"已统计部分 · ":""}${bytes(value)} · 参考线 ${gb} GB${ratio>=1?" · 已达参考线":ratio>=.8?" · 接近参考线":""}</small>
  </div>`;
}
function cloudReading(s) {
  const r=s.r2;
  const amount=b=>!b?"未取到数据":(b.partial?"至少 ":"")+bytes(b.bytes)+(b.count!=null?" · "+b.count+" 个文件":"");
  return r?cloudRow("媒体桶",amount(r.media))+cloudRow("备份桶",amount(r.vault))+
    (r.media&&r.vault?cloudRow("两桶合计",amount({bytes:r.media.bytes+r.vault.bytes,partial:r.media.partial||r.vault.partial})):"")+
    (r.media&&r.vault?storageGauge("两桶当前存量",r.media.bytes+r.vault.bytes,10,r.media.partial||r.vault.partial):"<p>有存储桶未返回结果，暂不计算总量。可重新查询。</p>")+
    `<p>查询于 ${officeDate(r.at)}（北京时间）${r.media?.partial||r.vault?.partial?"，文件较多，仅统计每桶前五批。":""}</p>`:
    `<p>${s.objects?"点击「查询 R2」统计两个桶中的文件，包含媒体副本、待清理文件和整库备份。":"本站尚未连接两个 R2 存储桶。"}</p>`;
}
function cloudUsage(s) {
  const row=cloudRow,reading=cloudReading(s);
  const docs=(path,label)=>`<a href="https://developers.cloudflare.com/${path}/pricing/" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
  return opsBox("Cloudflare 免费额度",`
    <div class="cloud-figures">
      <div><h3>本站当前存储</h3>${storageGauge("SQLite 数据库",s.bytes,5)}<div id="cloudReading" aria-live="polite">${reading}</div></div>
      <div><h3>账号共享的免费额度</h3>
        ${row("Durable Objects · SQLite","共 5 GB")}
        ${row("R2 标准存储","每月 10 GB·月")}
        <p>进度条将本站当前字节数与免费档容量作对照，1 GB 按十亿字节换算。其他项目共用额度，R2 按每日峰值取月平均。实际计费与剩余额度请看控制台。</p>
      </div>
    </div>
    <details><summary>请求与读写额度</summary>
      ${row("Workers 请求","每天 10 万次")}
      ${row("Durable Objects 请求","每天 10 万次")}
      ${row("Durable Objects 运行时长","每天 13,000 GB·秒")}
      ${row("SQLite 读取 / 写入","每天 500 万 / 10 万行")}
      ${row("R2 标准 A 类 / B 类操作","每月 100 万 / 1,000 万次")}
      <p>查询存储最多使用 10 次 R2 A 类操作，服务运行期间成功结果缓存 15 分钟。</p>
      <p>官方说明　${docs("workers/platform","Workers")}　${docs("durable-objects/platform","Durable Objects")}　${docs("r2","R2")}</p>
    </details>
    <p>这里列出免费档标准。请到 <a target="_blank" rel="noopener noreferrer" href="https://dash.cloudflare.com/">Cloudflare 控制台 ↗</a> 查看实际套餐和全账号用量。</p>`,
    s.objects?opsBtn("checkBuckets","查询 R2","hard-drive","","ops-btn muted"):"","cloud-usage");
}

function storagePanel() {
  const s=state.storage,cloud=s.engine==="Cloudflare";
  const jobStatus=(key,title)=>{
    const entry=s.jobs.find(row=>row.name===key);
    const label=entry?.error?"失败":entry?.succeeded?officeDate(entry.succeeded):"等待首次运行";
    return `<div class="ops-detail">${title}${labelStatus(label,entry?.error?"red":entry?.succeeded?"green":"gray")}</div>`+
      (entry?.error?`<p class="ops-hint">${esc(entry.error)}</p>`:"");
  };
  const cards=[["数据库",bytes(s.bytes)],["照片、语音、音乐、背景和头像",bytes(s.images.bytes)],["已存入 R2",s.images.objects+" 个"],
    [cloud?"等待迁移":"本地媒体",s.images.inline+" 个"],["待清理文件",s.pending+" 个"]];
  const summary=cards.map(([k,v])=>`<div class="ops-detail">${k}<b>${v}</b></div>`).join("");
  const jobs=jobStatus("daily","每日备份")+jobStatus("clean","过期清理")+
    (s.objects?jobStatus("migrate","照片迁移")+jobStatus("archive","手动云备份"):"");
  const failed=s.jobs.filter(r=>r.error).length;
  const crowded=s.spaces.filter(row=>!row.archived&&row.used>=row.capacity*.8).length;
  const latest=cloud?s.latestArchive:s.snapshots[0]?.at;
  const stale=latest&&Date.now()-latest>36*3600000;
  const health=`<section class="ops-box vault-health">
    <div><h2>${cloud?"最近的独立云备份":"最近的本地备份"}</h2>
      <strong>${latest?officeDate(latest):"尚无备份"}</strong>
      <p>${stale?"距上次备份已超过 36 小时，请检查维护任务。":failed?failed+" 个维护任务失败，请查看下方详情。":latest?"按北京时间显示。":"首次备份后在这里查看状态。"}</p></div>
    <div><h2>空间容量提醒</h2><strong>${crowded} 个空间</strong><p>已使用各自媒体额度的 80% 或更多。</p></div>
    ${cloud&&s.objects?`<div class="vault-tools">${latest?opsBtn("verifyArchive","校验最近备份","shield-check","","ops-btn muted"):""}
       <p id="archiveResult" role="status">校验会只读比对数据库快照摘要，媒体文件需另做恢复演练。</p></div>`:""}
    </section>`;
  const members=new Map();
  for (const user of state.users) {
    if (!members.has(user.spaceId)) members.set(user.spaceId,[]);
    members.get(user.spaceId).push(user.name);
  }
  const quotas=s.spaces.map(row=>{
    const people=members.get(row.id)||[];
    const label=people.length?people.join(" 与 "):"已封存空间";
    return `<div class="quota-row" data-full="${row.used>=row.capacity*.8}"><div><strong>${esc(label)}</strong><small>${esc(row.id.slice(0,8))} · ${row.count} 个文件</small></div>
      <div>${progress(row.used,row.capacity)}<small>${bytes(row.used)} / ${bytes(row.capacity)}</small></div>
      ${row.archived?labelStatus("已封存","gray"):opsBtn("setQuota","调整额度","settings",row.id,"ops-btn muted")}</div>`;
  }).join("");
  const trash=s.recycle.map(r=>`<div class="ops-detail"><span>${recycledNames[r.kind]} · ${esc(r.space.slice(0,8))}
    <small>${officeDate(r.removed)} 移除 · ${officeDate(r.expires)} 到期</small></span>${opsBtn("restorePost","恢复","rotate-ccw",r.id,"ops-btn muted")}</div>`).join("");
  const backups=s.snapshots.map(r=>`<details class="backup-detail"><summary>${officeDate(r.at)} · ${esc(r.kind==="R2"?"R2 云备份":r.kind)}</summary><code>${esc(r.id)}</code></details>`).join("");
  return `${cloud?cloudUsage(s):""}${health}<div class="ops-split">${opsBox("文件存储",summary+
      (s.objects&&s.images.inline?opsBtn("migrateImages","迁移下一批旧照片","cloud-upload"):""),
      labelStatus(s.objects?"R2 双份存储":cloud?"R2 未连接":"本地 SQLite",cloud&&!s.objects?"red":"blue"))}
    ${opsBox("维护任务",jobs+`<p class="ops-hint">${cloud?"按北京时间每日 03:15 备份，失败后逐小时重试。恢复书签和独立云备份分开保存。":"服务器运行时每日备份至 backups 目录。请另存副本到安全位置。"}</p>`,
    s.objects?opsBtn("archiveNow","立即云备份","database-backup"):"")}</div>
    ${opsBox("共享媒体额度",`<p class="ops-hint">新空间默认 ${s.defaultMiB} MiB，按文件字节数计量。调低额度不会删除现有文件。</p>${quotas||adminBlank("还没有配对空间")}`)}
    ${opsBox("审核回收站",`<p class="ops-hint">保留 7 天。恢复将使原空间重新看到该条记录，未通过审核的违规内容请勿恢复。</p>${trash||adminBlank("暂无记录")}`)}
    ${opsBox("备份与恢复书签",`<p class="ops-hint">自动备份保留 30 天。展开记录可复制文件名或书签。整库恢复需先在独立环境校验。</p>`+(backups||adminBlank("还没有备份记录")))}`;
}
